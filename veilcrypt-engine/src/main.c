#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <limits.h>
#include <sys/stat.h>
#include <termios.h>
#include <unistd.h>
#include <openssl/crypto.h>

#include "file_io.h"
#include "keyderive.h"
#include "crypto.h"
#include "format.h"

#define MAX_PASSWORD_LEN 1024

static void print_usage(const char *prog_name)
{
  fprintf(stderr, "Usage:\n");
  fprintf(stderr, "  %s encrypt <input_file> --password-stdin\n", prog_name);
  fprintf(stderr, "  %s decrypt <input_file%s> --password-stdin\n", prog_name, VEIL_EXTENSION);
  fprintf(stderr, "  %s encrypt|decrypt <file> <password>   (legacy: password is visible in the process list)\n", prog_name);
}

// Piped stdin is byte-exact; terminal input is a single hidden line.
static int read_password_stdin(char *buf, size_t size)
{
  int tty = isatty(STDIN_FILENO);
  struct termios oldt;
  if (tty)
  {
    if (tcgetattr(STDIN_FILENO, &oldt) != 0)
      return -1;
    struct termios hidden = oldt;
    hidden.c_lflag &= ~(tcflag_t)ECHO;
    if (tcsetattr(STDIN_FILENO, TCSAFLUSH, &hidden) != 0)
      return -1;
    fprintf(stderr, "Password: ");
  }
  size_t n = 0;
  int c, invalid = 0;
  while ((c = fgetc(stdin)) != EOF)
  {
    if (tty && c == '\n')
      break;
    if (c == 0 || n >= size - 1)
    {
      invalid = 1;
      break;
    }
    buf[n++] = (char)c;
  }
  buf[n] = '\0';
  if (tty)
  {
    if (tcsetattr(STDIN_FILENO, TCSANOW, &oldt) != 0)
      invalid = 1;
    fprintf(stderr, "\n");
  }
  return invalid || ferror(stdin) ? -1 : 0;
}

static int file_exists(const char *path)
{
  struct stat buffer;
  return (lstat(path, &buffer) == 0);
}

static int confirm_overwrite(const char *path)
{
  (void)path;
  if (!isatty(STDIN_FILENO)) return 0;
  printf("Output already exists. Overwrite? (y/n): ");
  fflush(stdout);

  char response[8];
  if (fgets(response, sizeof(response), stdin) == NULL)
  {
    return 0;
  }

  return (response[0] == 'y' || response[0] == 'Y');
}

static int build_encrypted_name(const char *input_path, char *out_path, size_t out_size)
{
  const char *base = path_basename(input_path);
  const char *dot = strrchr(base, '.');
  size_t prefix = dot ? (size_t)(dot - input_path) : strlen(input_path);
  if (prefix + strlen(VEIL_EXTENSION) + 1 > out_size)
    return -1;
  memcpy(out_path, input_path, prefix);
  strcpy(out_path + prefix, VEIL_EXTENSION);
  return 0;
}

static int do_encrypt(const char *input_path, const char *password)
{
  if (strlen(password) == 0)
  {
    fprintf(stderr, "Error: password cannot be empty\n");
    return 1;
  }

  // Store only the file name, never the directories it was found in
  const char *stored_name = path_basename(input_path);
  if (!is_safe_filename(stored_name))
  {
    fprintf(stderr, "Error: input file name is not valid\n");
    return 1;
  }

  char output_path[PATH_MAX];
  if (build_encrypted_name(input_path, output_path, sizeof(output_path)) != 0)
  {
    fprintf(stderr, "Error: output path too long\n");
    return 1;
  }

  if (strcmp(input_path, output_path) == 0)
  {
    fprintf(stderr, "Error: output path would be identical to input path\n");
    return 1;
  }

  if (file_exists(output_path))
  {
    if (!confirm_overwrite(output_path))
    {
      printf("Encryption cancelled.\n");
      return 1;
    }
  }

  size_t plaintext_len = 0;
  unsigned char *plaintext = read_file_to_buffer(input_path, &plaintext_len);
  if (plaintext == NULL)
  {
    fprintf(stderr, "Error: could not read input file\n");
    return 1;
  }

  if (plaintext_len > (size_t)INT_MAX)
  {
    fprintf(stderr, "Error: file too large (limit is 2 GiB)\n");
    OPENSSL_cleanse(plaintext, plaintext_len);
    free(plaintext);
    return 1;
  }

  unsigned char salt[SALT_LEN];
  unsigned char key[KEY_LEN];

  if (generate_salt(salt) != 0)
  {
    fprintf(stderr, "Error: salt generation failed\n");
    OPENSSL_cleanse(plaintext, plaintext_len);
    free(plaintext);
    return 1;
  }
  if (derive_key(password, salt, key) != 0)
  {
    fprintf(stderr, "Error: key derivation failed\n");
    OPENSSL_cleanse(plaintext, plaintext_len);
    free(plaintext);
    return 1;
  }

  unsigned char iv[IV_LEN];
  unsigned char tag[TAG_LEN];
  if (generate_iv(iv) != 0)
  {
    fprintf(stderr, "Error: IV generation failed\n");
    OPENSSL_cleanse(key, sizeof(key));
    OPENSSL_cleanse(plaintext, plaintext_len);
    free(plaintext);
    return 1;
  }

  unsigned char *ciphertext = malloc(plaintext_len > 0 ? plaintext_len : 1);
  if (ciphertext == NULL)
  {
    fprintf(stderr, "Error: memory allocation failed\n");
    OPENSSL_cleanse(key, sizeof(key));
    OPENSSL_cleanse(plaintext, plaintext_len);
    free(plaintext);
    return 1;
  }

  int ciphertext_len = encrypt_data(key, plaintext, (int)plaintext_len, iv,
                                    NULL, 0, ciphertext, tag);
  OPENSSL_cleanse(key, sizeof(key));
  OPENSSL_cleanse(plaintext, plaintext_len);
  free(plaintext);

  if (ciphertext_len < 0)
  {
    fprintf(stderr, "Error: encryption failed\n");
    free(ciphertext);
    return 1;
  }

  if (write_vlt_file(output_path, salt, iv, tag, stored_name,
                     ciphertext, (size_t)ciphertext_len) != 0)
  {
    fprintf(stderr, "Error: could not write output file\n");
    free(ciphertext);
    return 1;
  }

  free(ciphertext);
  printf("Encrypted successfully\n");
  return 0;
}

static int do_decrypt(const char *input_path, const char *password)
{
  if (strlen(password) == 0)
  {
    fprintf(stderr, "Error: password cannot be empty\n");
    return 1;
  }

  unsigned char salt[SALT_LEN];
  unsigned char iv[IV_LEN];
  unsigned char tag[TAG_LEN];
  char *original_filename = NULL;
  unsigned char *ciphertext = NULL;
  size_t ciphertext_len = 0;
  int version = 0;

  if (read_vlt_file(input_path, salt, iv, tag, &original_filename,
                    &ciphertext, &ciphertext_len, &version) != 0)
  {
    fprintf(stderr, "Error: could not read or parse input\n");
    return 1;
  }

  char output_path[PATH_MAX];
  size_t prefix = (size_t)(path_basename(input_path) - input_path);
  if (prefix + strlen(original_filename) + 1 > sizeof(output_path))
  {
    fprintf(stderr, "Error: output path too long\n");
    free(original_filename);
    free(ciphertext);
    return 1;
  }
  memcpy(output_path, input_path, prefix);
  strcpy(output_path + prefix, original_filename);

  if (file_exists(output_path))
  {
    if (!confirm_overwrite(output_path))
    {
      printf("Decryption cancelled.\n");
      free(original_filename);
      free(ciphertext);
      return 1;
    }
  }

  unsigned char key[KEY_LEN];
  if (derive_key(password, salt, key) != 0)
  {
    fprintf(stderr, "Error: key derivation failed\n");
    free(original_filename);
    free(ciphertext);
    return 1;
  }

  unsigned char *plaintext = malloc(ciphertext_len > 0 ? ciphertext_len : 1);
  if (plaintext == NULL)
  {
    fprintf(stderr, "Error: memory allocation failed\n");
    OPENSSL_cleanse(key, sizeof(key));
    free(original_filename);
    free(ciphertext);
    return 1;
  }

  // VLT2 authenticates the header and file name; legacy VLT1 files have no AAD
  unsigned char aad[AAD_MAX];
  size_t aad_len = (version == 2) ? build_aad(aad, salt, iv, original_filename) : 0;

  int plaintext_len = decrypt_data(key, ciphertext, (int)ciphertext_len, iv, tag,
                                   aad, (int)aad_len, plaintext);
  OPENSSL_cleanse(key, sizeof(key));
  free(ciphertext);

  if (plaintext_len < 0)
  {
    fprintf(stderr, "Error: decryption failed (wrong password or corrupted file)\n");
    free(original_filename);
    OPENSSL_cleanse(plaintext, ciphertext_len);
    free(plaintext);
    return 1;
  }

  if (write_buffer_to_file(output_path, plaintext, (size_t)plaintext_len) != 0)
  {
    fprintf(stderr, "Error: could not write output file\n");
    free(original_filename);
    OPENSSL_cleanse(plaintext, ciphertext_len);
    free(plaintext);
    return 1;
  }

  printf("Decrypted successfully\n");
  free(original_filename);
  OPENSSL_cleanse(plaintext, (size_t)plaintext_len);
  free(plaintext);
  return 0;
}

int main(int argc, char *argv[])
{
  if (argc != 4 && !(argc == 3 && isatty(STDIN_FILENO)))
  {
    print_usage(argv[0]);
    return 1;
  }

  const char *command = argv[1];
  const char *input_path = argv[2];
  const char *password = argc == 4 ? argv[3] : NULL;

  char pw_buf[MAX_PASSWORD_LEN + 1] = {0};
  if (argc == 3 || strcmp(argv[3], "--password-stdin") == 0)
  {
    if (read_password_stdin(pw_buf, sizeof(pw_buf)) != 0)
    {
      OPENSSL_cleanse(pw_buf, sizeof(pw_buf));
      fprintf(stderr, "Error: could not read password\n");
      return 1;
    }
    password = pw_buf;
  }

  int rc;
  if (strcmp(command, "encrypt") == 0)
  {
    rc = do_encrypt(input_path, password);
  }
  else if (strcmp(command, "decrypt") == 0)
  {
    rc = do_decrypt(input_path, password);
  }
  else
  {
    fprintf(stderr, "Error: unknown command\n");
    print_usage(argv[0]);
    rc = 1;
  }

  OPENSSL_cleanse(pw_buf, sizeof(pw_buf));
  return rc;
}
