import api from './api';

/** A name as part of a file name. */
export const fileName = (text, otherwise) => text.replace(/[^\p{L}\p{M}\p{N} -]/gu, '').trim().slice(0, 60) || otherwise;

/** Saves what the server sends as a file, with the sign-in that the app uses. */
export default async function download(path, name) {
  const { data } = await api.get(path, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // some phones start late
}
