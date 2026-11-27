import { redirect } from "next/navigation";

/** The Library tab opens on Research. */
export default async function LibraryIndex({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  redirect(`/books/${bookId}/library/research`);
}
