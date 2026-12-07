import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { blogPosts } from "@/db/schema";
import { savePostAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import BlogPostForm from "@/components/admin/BlogPostForm";
import { legacyBlocksFromContent, parseBlogBlocks } from "@/lib/blog-blocks";
import { getInternalLinkSuggestions } from "@/lib/internal-link-suggestions";
import ContentRevisions from "@/components/admin/ContentRevisions";
import { listRevisions } from "@/lib/content-revisions";

export const dynamic = "force-dynamic";

export const metadata = { title: "ویرایش مقاله | پنل مدیریت" };

/**
 * نسخه ۲.۱۰ — ویرایشگر مقاله.
 *
 * نکته‌ی مهم سازگاری: مقاله‌های قبل از این نسخه فقط `content` دارند (متن
 * ساده‌ی خط‌به‌خط). اگر بلوکی نداشته باشند، همان متن به بلوک‌های «پاراگراف»
 * تبدیل و به ویرایشگر داده می‌شود؛ یعنی ادمین متن قبلی‌اش را می‌بیند و فقط
 * کافی است عکس‌ها/تیترها را لابه‌لای همان پاراگراف‌ها اضافه کند. تا وقتی
 * ذخیره نکند، دیتابیس دست‌نخورده می‌ماند و سایت همان نسخه‌ی قدیمی را نشان
 * می‌دهد.
 */
export default async function AdminBlogEditPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "blog")) redirect("/admin");

  const { id } = await params;
  const rows = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
  const post = rows[0];
  if (!post) notFound();

  const savedBlocks = parseBlogBlocks(post.blocks);
  const legacyConverted = savedBlocks.length === 0 && post.content.trim().length > 0;
  // نسخه ۳.۳ — پیشنهاد لینک داخلی در ویرایشگر (صفحه‌های سایت + مقاله‌ها)
  const linkSuggestions = await getInternalLinkSuggestions();
  const revisions = await listRevisions("blog_post", post.id, 12);

  return (
    <>
      <BlogPostForm
      action={savePostAction}
      legacyConverted={legacyConverted}
      linkSuggestions={linkSuggestions}
      canEditAuthorProfile={post.authorId === me.id}
      post={{
        id: post.id,
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt,
        blocks: savedBlocks.length > 0 ? savedBlocks : legacyBlocksFromContent(post.content),
        coverImage: post.coverImage,
        seoTitle: post.seoTitle,
        metaDescription: post.metaDescription,
        keywords: post.keywords,
        authorName: post.authorName,
        isPublished: post.isPublished,
      }}
      />
      <div className="mt-4">
        <ContentRevisions
          entityType="blog_post"
          entityId={post.id}
          revisions={revisions}
          publicHref={`/blog/${post.slug}`}
        />
      </div>
    </>
  );
}
