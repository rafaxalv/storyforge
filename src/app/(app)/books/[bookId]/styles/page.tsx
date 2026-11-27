import { redirect } from "next/navigation";

/** The Writing styles tab opens on Voices. */
export default async function StylesIndex({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  redirect(`/books/${bookId}/styles/voices`);
}
