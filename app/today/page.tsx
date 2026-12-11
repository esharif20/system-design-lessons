import { redirect } from "next/navigation";

// Today's list now leads the Practice page (GH-84); old links and bookmarks still arrive.
export default function TodayPage() {
  redirect("/practice");
}
