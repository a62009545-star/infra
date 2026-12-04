// Persistence. Supabase (Postgres + Storage) when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
// are configured, otherwise the browser's IndexedDB so the app still works stand-alone.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { del, get, set } from 'idb-keyval';
import type { RawRecord, Settings, UploadMeta } from './types';

export type Progress = (done: number, total: number, label?: string) => void;

export interface DataStore {
  mode: 'supabase' | 'local';
  listUploads(): Promise<UploadMeta[]>;
  loadRecords(onProgress?: Progress): Promise<RawRecord[]>;
  addUpload(meta: UploadMeta, records: RawRecord[], file: File | null, onProgress?: Progress): Promise<void>;
  deleteUpload(meta: UploadMeta): Promise<void>;
  getSettings(): Promise<Partial<Settings> | null>;
  saveSettings(s: Settings): Promise<void>;
  downloadOriginal(meta: UploadMeta): Promise<Blob | null>;
}

const SB_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SB_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = SB_URL && SB_KEY ? createClient(SB_URL, SB_KEY) : null;

const BUCKET = 'incident-files';
const BATCH = 500;
const PAGE = 1000;

class SupabaseStore implements DataStore {
  mode = 'supabase' as const;
  constructor(private sb: SupabaseClient) {}

  async listUploads(): Promise<UploadMeta[]> {
    const { data, error } = await this.sb.from('nia_uploads').select('*').order('uploaded_at', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      fileName: r.file_name,
      fileSize: r.file_size ?? 0,
      uploadedAt: r.uploaded_at,
      rowCount: r.row_count,
      columns: r.columns ?? [],
      dateColumns: r.date_columns ?? [],
      validation: r.validation,
      storagePath: r.storage_path,
    }));
  }

  async loadRecords(onProgress?: Progress): Promise<RawRecord[]> {
    const { count, error: cErr } = await this.sb.from('nia_incidents').select('id', { count: 'exact', head: true });
    if (cErr) throw cErr;
    const total = count ?? 0;
    const out: RawRecord[] = [];
    let lastId = 0;
    // keyset pagination (stable and fast for large tables)
    for (;;) {
      const { data, error } = await this.sb
        .from('nia_incidents')
        .select('id, upload_id, sheet, row_index, data')
        .gt('id', lastId)
        .order('id', { ascending: true })
        .limit(PAGE);
      if (error) throw error;
      if (!data || data.length === 0) break;
      for (const r of data) out.push({ uploadId: r.upload_id, sheet: r.sheet, row: r.row_index, data: r.data });
      lastId = data[data.length - 1].id;
      onProgress?.(out.length, total, 'Loading incidents');
      if (data.length < PAGE) break;
    }
    return out;
  }

  async addUpload(meta: UploadMeta, records: RawRecord[], file: File | null, onProgress?: Progress) {
    let storagePath: string | null = null;
    if (file) {
      const path = `${meta.id}/${file.name.replace(/[^\w.\- ]+/g, '_')}`;
      const { error } = await this.sb.storage.from(BUCKET).upload(path, file, { upsert: true });
      if (!error) storagePath = path; // original file storage is best-effort; records are the source of truth
      else console.warn('Original file not stored:', error.message);
    }
    const { error } = await this.sb.from('nia_uploads').insert({
      id: meta.id,
      file_name: meta.fileName,
      file_size: meta.fileSize,
      uploaded_at: meta.uploadedAt,
      row_count: meta.rowCount,
      columns: meta.columns,
      date_columns: meta.dateColumns,
      validation: meta.validation,
      storage_path: storagePath,
    });
    if (error) throw error;
    try {
      for (let i = 0; i < records.length; i += BATCH) {
        const chunk = records.slice(i, i + BATCH).map((r) => ({ upload_id: meta.id, sheet: r.sheet, row_index: r.row, data: r.data }));
        const { error: e } = await this.sb.from('nia_incidents').insert(chunk);
        if (e) throw e;
        onProgress?.(Math.min(i + BATCH, records.length), records.length, `Saving ${meta.fileName}`);
      }
    } catch (e) {
      await this.deleteUpload({ ...meta, storagePath }); // roll back partial import
      throw e;
    }
  }

  async deleteUpload(meta: UploadMeta) {
    const { error } = await this.sb.from('nia_uploads').delete().eq('id', meta.id); // cascades to nia_incidents
    if (error) throw error;
    if (meta.storagePath) await this.sb.storage.from(BUCKET).remove([meta.storagePath]);
  }

  async getSettings() {
    const { data, error } = await this.sb.from('nia_settings').select('value').eq('key', 'global').maybeSingle();
    if (error) throw error;
    return (data?.value as Partial<Settings>) ?? null;
  }

  async saveSettings(s: Settings) {
    const { error } = await this.sb.from('nia_settings').upsert({ key: 'global', value: s, updated_at: new Date().toISOString() });
    if (error) throw error;
  }

  async downloadOriginal(meta: UploadMeta) {
    if (!meta.storagePath) return null;
    const { data, error } = await this.sb.storage.from(BUCKET).download(meta.storagePath);
    if (error) throw error;
    return data;
  }
}

class LocalStore implements DataStore {
  mode = 'local' as const;
  async listUploads() {
    return ((await get('nia:uploads')) as UploadMeta[] | undefined) ?? [];
  }
  async loadRecords(onProgress?: Progress) {
    const uploads = await this.listUploads();
    const out: RawRecord[] = [];
    let i = 0;
    for (const u of uploads) {
      const recs = ((await get(`nia:records:${u.id}`)) as RawRecord[] | undefined) ?? [];
      for (const r of recs) out.push(r);
      onProgress?.(++i, uploads.length, 'Loading incidents');
    }
    return out;
  }
  async addUpload(meta: UploadMeta, records: RawRecord[], file: File | null) {
    await set(`nia:records:${meta.id}`, records);
    if (file) await set(`nia:file:${meta.id}`, file);
    const list = await this.listUploads();
    list.push({ ...meta, storagePath: file ? `local:${meta.id}` : null });
    await set('nia:uploads', list);
  }
  async deleteUpload(meta: UploadMeta) {
    const list = (await this.listUploads()).filter((u) => u.id !== meta.id);
    await set('nia:uploads', list);
    await del(`nia:records:${meta.id}`);
    await del(`nia:file:${meta.id}`);
  }
  async getSettings() {
    return ((await get('nia:settings')) as Partial<Settings> | undefined) ?? null;
  }
  async saveSettings(s: Settings) {
    await set('nia:settings', s);
  }
  async downloadOriginal(meta: UploadMeta) {
    return ((await get(`nia:file:${meta.id}`)) as Blob | undefined) ?? null;
  }
}

export const store: DataStore = supabase ? new SupabaseStore(supabase) : new LocalStore();
