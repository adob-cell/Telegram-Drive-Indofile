/** Satu simpul pohon kategori (Induk -> Sub-folder). */
export interface CategoryNode {
  category_id: string;
  parent_id: string;
  nama_folder: string;
  channel_id: string;
  urutan: number;
}

export interface User {
  username: string;
  nama: string;
  konter: string;
  paket: string;
  hwid: string;
  role: "ADMIN" | "MEMBER";
  expired_date: string;
  quota_used_gb: number;
  quota_limit_gb: number;
  next_reset_date: string;
}

export interface ServerConfig {
  api_id: string;
  api_hash: string;
  admin_wa: string;
  main_channel: string;
  upload_member_channel: string;
}

export interface CatalogFile {
  file_id: string;
  tanggal: string;
  nama_file: string;
  kategori: string;
  kontributor: string;
  ukuran_gb: number;
  struktur_part: string;
  channel_id: string | number;
  message_id: string | number;
}

export interface UploadRequest {
  request_id: string;
  tanggal: string;
  username?: string;
  hwid?: string;
  nama_file: string;
  kategori: string;
  ukuran_gb: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "UPLOADED";
}

export interface MemberRow {
  username: string;
  nama: string;
  konter: string;
  whatsapp: string | number;
  paket: string;
  hwid: string;
  role: string;
  status: string;
  expired_date: string;
  quota_used_gb: number;
  quota_limit_gb: number;
}

export interface Session {
  token: string;
  user: User;
  config: ServerConfig;
  categories: CategoryNode[];
  catalog: CatalogFile[];
}
