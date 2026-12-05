import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export function createStore(directory) {
  const records = new Map();
  const idOK = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
  const pathFor = (kind, id) =>
    join(directory, kind + '-' + id + (kind === 'booklet' ? '.pdf' : '.json'));
  return {
    async put(kind, id, data) {
      if (!idOK(id)) throw new Error('Invalid record ID');
      if (directory) {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const path = pathFor(kind, id),
          temp = path + '.' + randomUUID();
        await writeFile(temp, kind === 'booklet' ? data : JSON.stringify(data), { mode: 0o600 });
        await rename(temp, path);
      }
      if (records.size >= 220) records.delete(records.keys().next().value);
      records.set(kind + id, data);
      return data;
    },
    async get(kind, id) {
      if (!idOK(id)) return null;
      if (records.has(kind + id)) return records.get(kind + id);
      if (!directory) return null;
      try {
        const data = await readFile(pathFor(kind, id));
        return kind === 'booklet' ? data : JSON.parse(data);
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
  };
}
