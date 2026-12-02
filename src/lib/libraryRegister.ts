export type LibraryEntry = {
  id: string;
  serial: number;
  title: string;
  author: string;
  part: string;
  edition: string;
  binding: string;
  publisher: string;
  publication: string;
  dinars: string;
  fils: string;
  sender: string;
  incomingNumber: string;
  incomingDate: string;
  outgoingMethod: string;
  outgoingNumber: string;
  outgoingDate: string;
  notes: string;
  classification: string;
};

export const libraryStorageKey = (userId: string) => "school_library_register_" + userId;

export function publicLibraryEntry({ dinars: _dinars, fils: _fils, id: _id, ...entry }: LibraryEntry) {
  return entry;
}

export type SharedLibraryEntry = ReturnType<typeof publicLibraryEntry>;
