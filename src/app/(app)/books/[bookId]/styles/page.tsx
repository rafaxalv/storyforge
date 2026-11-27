import { redirect } from "next/navigation";
import { stylesHref } from "../../_styles/shell";

/** The Writing styles tab opens on Voices. */
export default async function StylesIndex({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  redirect(stylesHref(bookId, "voices"));
}
