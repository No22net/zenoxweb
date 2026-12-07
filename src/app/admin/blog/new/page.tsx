import { redirect } from "next/navigation";
import { savePostAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import BlogPostForm from "@/components/admin/BlogPostForm";
import { getInternalLinkSuggestions } from "@/lib/internal-link-suggestions";
import { displayName } from "@/lib/staff-profile";

export const dynamic = "force-dynamic";

export const metadata = { title: "مقاله‌ی جدید | پنل مدیریت" };

/**
 * نسخه ۲.۱۰ — صفحه‌ی ویرایشگر مقاله‌ی تازه (همان فرم ماژولار ویرایش).
 * نسخه ۳.۳ — فهرست لینک‌های پیشنهادی (صفحه‌ها + مقاله‌های منتشرشده) هم
 * این‌جا خوانده و به ویرایشگر داده می‌شود تا «درج لینک» یک کلیک باشد.
 */
export default async function AdminBlogNewPage() {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "blog")) redirect("/admin");
  const linkSuggestions = await getInternalLinkSuggestions();
  return (
    <BlogPostForm
      action={savePostAction}
      linkSuggestions={linkSuggestions}
      defaultAuthorName={displayName(me)}
    />
  );
}
