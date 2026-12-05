import type { ReactNode } from "react";
import {
  ShieldIcon,
  LockIcon,
  ZapIcon,
  EyeOffIcon,
  FileLockIcon,
  TerminalIcon,
  UploadIcon,
  KeyRoundIcon,
  DownloadIcon,
  CodeIcon,
  FileTextIcon,
  ServerCrashIcon,
  GitBranchIcon,
  AlertTriangleIcon,
} from "lucide-react";

export interface FooterLinkSection {
  title: string;
  links: string[];
}

export interface FeatureItem {
  icon: ReactNode;
  title: string;
  desc: string;
}

export interface HowItWorksItem {
  num: string;
  icon: ReactNode;
  title: string;
  desc: string;
}

export interface UseCaseItem {
  icon: ReactNode;
  title: string;
  desc: string;
}

export interface TrustPointItem {
  icon: ReactNode;
  title: string;
  desc: string;
}

export const homefooterLinks: FooterLinkSection[] = [
  {
    title: "Product",
    links: ["Encrypt a File", "Decrypt a File", "CLI Tool", "How It Works"],
  },
  {
    title: "Resources",
    links: ["Documentation", "GitHub", "Security Model", "Support"],
  },
  {
    title: "Company",
    links: ["About Us", "Careers", "Contact", "Press"],
  },
  {
    title: "Legal",
    links: ["Privacy Policy", "Terms of Service", "Cookie Policy"],
  },
];

export const homeFeaturesData: FeatureItem[] = [
  {
    icon: <LockIcon size={28} />,
    title: "AES-256-GCM",
    desc: "Industry-standard authenticated encryption powered by a native C engine — not a JS shim.",
  },
  {
    icon: <ZapIcon size={28} />,
    title: "Local CLI",
    desc: "Run the standalone engine on your own machine. Files are buffered in memory during processing.",
  },
  {
    icon: <EyeOffIcon size={28} />,
    title: "Temporary File Storage",
    desc: "The web server uses private temporary directories and attempts cleanup after each request.",
  },
  {
    icon: <ShieldIcon size={28} />,
    title: "Strong Key Derivation",
    desc: "Your password is never used directly — PBKDF2 derives a secure key with a unique salt.",
  },
  {
    icon: <TerminalIcon size={28} />,
    title: "Open C Core",
    desc: "The encryption engine is auditable source, not a black box — inspect exactly what runs.",
  },
  {
    icon: <FileLockIcon size={28} />,
    title: "Any File Type",
    desc: "Documents, images, archives — Veilcrypt seals and unseals whatever you throw at it.",
  },
];

export const homeHowItWorksData: HowItWorksItem[] = [
  {
    num: "01",
    icon: <UploadIcon size={24} />,
    title: "Upload Your File",
    desc: "Drop in the file you want to seal — or one you need to unseal.",
  },
  {
    num: "02",
    icon: <KeyRoundIcon size={24} />,
    title: "Set Your Key",
    desc: "The web app sends your password to the server, where PBKDF2 derives the encryption key.",
  },
  {
    num: "03",
    icon: <DownloadIcon size={24} />,
    title: "Get Your Sealed File",
    desc: "The server runs the C engine and returns your encrypted file as a download.",
  },
];

export const homeUseCasesData: UseCaseItem[] = [
  {
    icon: <CodeIcon size={24} />,
    title: "Developers",
    desc: "Encrypt API keys, .env files, and credentials before committing to shared repos or backups.",
  },
  {
    icon: <FileTextIcon size={24} />,
    title: "Personal Documents",
    desc: "Seal tax records, contracts, and IDs before storing them on cloud drives or USB backups.",
  },
  {
    icon: <ShieldIcon size={24} />,
    title: "Sensitive Files",
    desc: "Protect medical records, financial statements, or anything you'd rather not leave exposed.",
  },
];

export const homeTrustPointsData: TrustPointItem[] = [
  {
    icon: <ServerCrashIcon size={22} />,
    title: "Know Where Processing Happens",
    desc: "The web server receives your file and password. The standalone CLI keeps processing on your own machine.",
  },
  {
    icon: <GitBranchIcon size={22} />,
    title: "Open-Source C Core",
    desc: "The encryption engine isn't a black box. Every line handling your keys and file data is auditable, not hidden behind a proprietary API.",
  },
  {
    icon: <AlertTriangleIcon size={22} />,
    title: "Temporary Storage and Cleanup",
    desc: "Uploads and results use private filesystem directories. Cleanup is attempted after requests; deletion does not guarantee secure erasure.",
  },
];
