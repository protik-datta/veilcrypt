#include "file_io.h"
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <string.h>
#include <limits.h>

unsigned char *read_file_to_buffer(const char *filepath, size_t *out_size)
{
  FILE *fp = fopen(filepath, "rb");
  if (fp == NULL)
  {
    perror("read_file_to_buffer: fopen failed");
    return NULL;
  }

  // Find file size
  if (fseek(fp, 0, SEEK_END) != 0)
  {
    perror("read_file_to_buffer: fseek failed");
    fclose(fp);
    return NULL;
  }
  long size = ftell(fp);
  if (size < 0)
  {
    perror("read_file_to_buffer: ftell failed");
    fclose(fp);
    return NULL;
  }
  rewind(fp);

  if (size > INT_MAX)
  {
    fprintf(stderr, "read_file_to_buffer: file too large\n");
    fclose(fp);
    return NULL;
  }
  unsigned char *buffer = malloc(size > 0 ? (size_t)size : 1);
  if (buffer == NULL)
  {
    fprintf(stderr, "read_file_to_buffer: malloc failed\n");
    fclose(fp);
    return NULL;
  }

  size_t bytes_read = fread(buffer, 1, (size_t)size, fp);
  fclose(fp);

  if (bytes_read != (size_t)size)
  {
    fprintf(stderr, "read_file_to_buffer: short read (%zu of %ld bytes)\n", bytes_read, size);
    free(buffer);
    return NULL;
  }

  *out_size = bytes_read;
  return buffer;
}

FILE *secure_tmp_open(const char *final_path, char *tmp_path, size_t tmp_size)
{
  int n = snprintf(tmp_path, tmp_size, "%s.tmp.XXXXXX", final_path);
  if (n < 0 || (size_t)n >= tmp_size)
  {
    fprintf(stderr, "secure_tmp_open: path too long\n");
    return NULL;
  }

  int fd = mkstemp(tmp_path); // creates the file with mode 0600
  if (fd < 0)
  {
    perror("secure_tmp_open: mkstemp failed");
    return NULL;
  }

  FILE *fp = fdopen(fd, "wb");
  if (fp == NULL)
  {
    perror("secure_tmp_open: fdopen failed");
    close(fd);
    unlink(tmp_path);
    return NULL;
  }
  return fp;
}

void secure_tmp_abort(FILE *fp, const char *tmp_path)
{
  fclose(fp);
  unlink(tmp_path);
}

int secure_tmp_commit(FILE *fp, const char *tmp_path, const char *final_path)
{
  // Surface disk-full / I/O errors instead of reporting a false success
  if (fflush(fp) != 0 || ferror(fp) || fsync(fileno(fp)) != 0)
  {
    perror("secure_tmp_commit: write failed");
    secure_tmp_abort(fp, tmp_path);
    return -1;
  }
  if (fclose(fp) != 0)
  {
    perror("secure_tmp_commit: fclose failed");
    unlink(tmp_path);
    return -1;
  }
  if (rename(tmp_path, final_path) != 0)
  {
    perror("secure_tmp_commit: rename failed");
    unlink(tmp_path);
    return -1;
  }
  return 0;
}

int write_buffer_to_file(const char *filepath, const unsigned char *data, size_t size)
{
  char tmp_path[PATH_MAX + 16];
  FILE *fp = secure_tmp_open(filepath, tmp_path, sizeof(tmp_path));
  if (fp == NULL)
    return -1;

  if (size > 0 && fwrite(data, 1, size, fp) != size)
  {
    fprintf(stderr, "write_buffer_to_file: short write\n");
    secure_tmp_abort(fp, tmp_path);
    return -1;
  }

  return secure_tmp_commit(fp, tmp_path, filepath);
}
