import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { api } from '../api';
import { reportCardPdfPath } from '../api/family';
import { ApiError } from '../api/errors';

const FOLDER = 'attachments';

function safeName(id: number, name: string | null): string {
  const base = (name ?? 'attachment').replace(/[^\w.\- ]+/g, '_').slice(0, 80) || 'attachment';
  return `${id}-${base}`;
}

/**
 * Downloads a homework attachment with an AUTHENTICATED request (the file is private: no plain URL ever), saves it in the cache directory
 * and hands it to the system share / open sheet.
 */
export async function openHomeworkAttachment(homeworkId: number, fileName: string | null): Promise<void> {
  const { bytes, contentType } = await api.download(`/api/Homework/attachment/${homeworkId}`);

  const dir = new Directory(Paths.cache, FOLDER);
  if (!dir.exists) dir.create();
  const file = new File(dir, safeName(homeworkId, fileName));
  if (file.exists) file.delete();
  file.create();
  file.write(new Uint8Array(bytes));

  if (!(await Sharing.isAvailableAsync())) {
    throw new ApiError('unknown', "This device can't open files from the app.");
  }
  await Sharing.shareAsync(file.uri, { mimeType: contentType, dialogTitle: fileName ?? 'Attachment' });
}

/** A parent's child's PUBLISHED report card as a PDF: the same authenticated download to the cache folder (purged on sign-out), then the share / open sheet. */
export async function openReportCardPdf(studentId: string, publicationId: number): Promise<void> {
  const { bytes, contentType } = await api.download(reportCardPdfPath(studentId, publicationId));
  const dir = new Directory(Paths.cache, FOLDER);
  if (!dir.exists) dir.create();
  const file = new File(dir, safeName(publicationId, 'report-card.pdf'));
  if (file.exists) file.delete();
  file.create();
  file.write(new Uint8Array(bytes));
  if (!(await Sharing.isAvailableAsync())) throw new ApiError('unknown', "This device can't open files from the app.");
  await Sharing.shareAsync(file.uri, { mimeType: contentType, dialogTitle: 'Report card' });
}

/** A class's monthly attendance report as a PDF: the same authenticated download to the cache folder, then the share / open sheet. */
export async function openAttendanceReportPdf(path: string, sectionId: number, fileName: string): Promise<void> {
  const { bytes, contentType } = await api.download(path);
  const dir = new Directory(Paths.cache, FOLDER);
  if (!dir.exists) dir.create();
  const file = new File(dir, safeName(sectionId, fileName));
  if (file.exists) file.delete();
  file.create();
  file.write(new Uint8Array(bytes));
  if (!(await Sharing.isAvailableAsync())) throw new ApiError('unknown', "This device can't open files from the app.");
  await Sharing.shareAsync(file.uri, { mimeType: contentType, dialogTitle: 'Attendance report' });
}

/** Removes every downloaded attachment (called on sign-out: the next user must not find the previous user's files). */
export function clearAttachmentCache(): void {
  try {
    const dir = new Directory(Paths.cache, FOLDER);
    if (dir.exists) dir.delete();
  } catch {
    // best effort: the OS also clears the cache directory
  }
}

/** Any authenticated file: downloaded to the private cache, then handed to the share sheet (never a plain URL). */
export async function openFile(path: string, fileName: string, method?: 'POST', body?: unknown): Promise<void> {
  const { bytes, contentType } = await (method ? api.download(path, { method, body }) : api.download(path));
  const dir = new Directory(Paths.cache, FOLDER);
  if (!dir.exists) dir.create();
  const file = new File(dir, safeName(0, fileName));
  if (file.exists) file.delete();
  file.create();
  file.write(new Uint8Array(bytes));
  if (!(await Sharing.isAvailableAsync())) throw new ApiError('unknown', "This device can't open files from the app.");
  await Sharing.shareAsync(file.uri, { mimeType: contentType, dialogTitle: fileName });
}
