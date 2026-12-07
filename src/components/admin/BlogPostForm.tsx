"use client";

import Link from "next/link";
import { useState } from "react";
import FeedbackForm from "@/components/admin/FeedbackForm";
import BlogEditor from "@/components/admin/BlogEditor";
import BlogContent from "@/components/blog/BlogContent";
import ImageUploader from "@/components/ImageUploader";
import AiMetaButton from "@/components/AiMetaButton";
import SeoPreflight from "@/components/admin/SeoPreflight";
import { blockSummary, type BlogBlock } from "@/lib/blog-blocks";
import type { InternalLinkSuggestion } from "@/lib/internal-links";

/**
 * نسخه ۲.۱۰ — فرم ساخت/ویرایش مقاله با پیش‌نمایش زنده.
 *
 * چرا کلاینت است و نه فرم سروری مثل قبل؟ چون پیش‌نمایش باید «همان لحظه»
 * به‌روز شود: عنوان، خلاصه، کاور و بلوک‌ها (ویرایشگر کنارش) همه در state
 * همین کامپوننت نگه داشته می‌شوند و ستون سمت چپ دقیقاً همان چیزی را نشان
 * می‌دهد که بازدیدکننده می‌بیند. ارسال فرم به همان اکشن قبلی (`savePostAction`)
 * با همان نام فیلدها انجام می‌شود — هیچ تغییری در قرارداد سرور لازم نبود.
 */

export type BlogPostFormData = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  blocks: BlogBlock[];
  coverImage: string;
  seoTitle: string;
  metaDescription: string;
  keywords: string[];
  authorName: string;
  isPublished: boolean;
};

const EMPTY: BlogPostFormData = {
  id: "",
  title: "",
  slug: "",
  excerpt: "",
  blocks: [],
  coverImage: "",
  seoTitle: "",
  metaDescription: "",
  keywords: [],
  authorName: "",
  isPublished: false,
};

export default function BlogPostForm({
  action,
  post,
  legacyConverted = false,
  linkSuggestions,
  defaultAuthorName = "",
  canEditAuthorProfile = true,
}: {
  action: (formData: FormData) => Promise<unknown>;
  post?: BlogPostFormData | null;
  /** نام نمایشی حساب جاری برای مقاله‌ی تازه (از پروفایل خوانده می‌شود) */
  defaultAuthorName?: string;
  /** فقط نویسنده‌ی همان مقاله/مقاله‌ی تازه لینک ویرایش پروفایل را می‌بیند */
  canEditAuthorProfile?: boolean;
  /** متن مقاله‌ی قدیمی به بلوک تبدیل شده — یک راهنمای کوچک نشان می‌دهیم */
  legacyConverted?: boolean;
  /** لینک‌های پیشنهادی برای دیالوگ درج لینک در ویرایشگر (صفحه‌ها + مقاله‌ها) */
  linkSuggestions?: InternalLinkSuggestion[];
}) {
  const initial = post ?? { ...EMPTY, authorName: defaultAuthorName.trim() };
  const [title, setTitle] = useState(initial.title);
  const [excerpt, setExcerpt] = useState(initial.excerpt);
  const [cover, setCover] = useState(initial.coverImage);
  const [blocks, setBlocks] = useState<BlogBlock[]>(initial.blocks);
  const [showPreview, setShowPreview] = useState(false);
  const isEdit = Boolean(initial.id);

  return (
    <FeedbackForm
      action={action}
      label={isEdit ? "ذخیره مقاله" : "افزودن مقاله"}
      className="space-y-4"
    >
      <input type="hidden" name="id" value={initial.id} />

      {/* هدر: عنوان صفحه + سوییچ پیش‌نمایش (موبایل/تبلت) */}
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h1 className="text-lg font-black text-[var(--text-primary)]">
            {isEdit ? `ویرایش مقاله: ${initial.title}` : "مقاله‌ی تازه"}
          </h1>
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            {blocks.length > 0
              ? blockSummary(blocks)
              : legacyConverted
                ? "متن مقاله‌ی قبلی به بلوک‌های متنی تبدیل شد — می‌توانید بین‌شان عکس و هر چیز دیگری اضافه کنید."
                : "هر بخش مقاله یک بلوک است: متن، تیتر، عکس، گالری، لیست، ویدیو و…"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/blog" className="btn btn-ghost text-xs">
            بازگشت به فهرست
          </Link>
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="btn btn-ghost text-xs @4xl:hidden"
          >
            <span className="material-symbols text-base" aria-hidden>
              {showPreview ? "edit" : "visibility"}
            </span>
            {showPreview ? "ویرایش" : "پیش‌نمایش"}
          </button>
        </div>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* ============================ ستون ویرایش ============================ */}
        <div className={`space-y-4 ${showPreview ? "hidden @4xl:block" : "block"}`}>
          <section className="glass card grid gap-4 p-5 @3xl:grid-cols-2">
            <div className="@3xl:col-span-2">
              <label className="label">عنوان مقاله</label>
              <input
                name="title"
                className="input"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثلاً: چطور سایت فروشگاهی‌ات را سریع راه بیندازی؟"
              />
            </div>
            <div>
              <label className="label">اسلاگ (آدرس)</label>
              <input
                name="slug"
                dir="ltr"
                className="input"
                defaultValue={initial.slug}
                placeholder="خالی بگذارید تا از عنوان ساخته شود"
              />
            </div>
            <div>
              <label className="label">نویسنده (از حساب کاربری)</label>
              <div className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-3 py-2">
                <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {initial.authorName || "حساب شما"}
                </span>
                {canEditAuthorProfile ? (
                  <Link href="/admin/profile" className="shrink-0 text-[11px] font-bold text-[var(--brand)] hover:underline">
                    تغییر پروفایل
                  </Link>
                ) : (
                  <span className="shrink-0 text-[10px] text-[var(--text-tertiary)]">حساب نویسنده‌ی دیگر</span>
                )}
              </div>
              <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
                نام نویسنده از پروفایل حساب لاگین‌شده خوانده می‌شود و قابل تایپ دستی نیست.
              </p>
            </div>
            <div className="@3xl:col-span-2">
              <label className="label">خلاصه (در کارت فهرست و توضیحات متا)</label>
              <textarea
                name="excerpt"
                className="input min-h-20"
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="اگر خالی بماند، از ابتدای متن مقاله ساخته می‌شود."
              />
            </div>
            <div>
              <ImageUploader
                name="coverImage"
                defaultValue={initial.coverImage}
                label="تصویر شاخص (کاور)"
                onUploaded={setCover}
              />
            </div>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-xs font-bold">
                <input type="checkbox" name="isPublished" defaultChecked={initial.isPublished} className="h-4 w-4" />
                منتشر شود (در سایت دیده شود)
              </label>
              <p className="text-[11px] leading-5 text-[var(--text-tertiary)]">
                اگر تیک نخورد، مقاله به‌صورت پیش‌نویس ذخیره می‌شود و فقط در پنل دیده می‌شود.
              </p>
            </div>
          </section>

          {/* storageKey: پیش‌نویس خودکار محلی برای هر مقاله جدا نگه داشته می‌شود */}
          <BlogEditor
            initial={blocks}
            onChange={setBlocks}
            storageKey={isEdit ? `post-${initial.id}` : "new"}
            linkSuggestions={linkSuggestions}
          />

          <section className="glass card grid gap-4 p-5 @3xl:grid-cols-2">
            <div className="@3xl:col-span-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">سئوی مقاله</h3>
              <AiMetaButton target="blog" />
            </div>
            <div className="@3xl:col-span-2">
              <label className="label">عنوان سئو</label>
              <input name="seoTitle" className="input" defaultValue={initial.seoTitle} placeholder="عنوانی که در نتایج گوگل نمایش داده می‌شود" />
            </div>
            <div>
              <label className="label">کلمات کلیدی (با کاما جدا کنید)</label>
              <input name="keywords" className="input" defaultValue={initial.keywords.join(", ")} />
            </div>
            <div className="@3xl:col-span-2">
              <label className="label">توضیحات متا</label>
              <textarea name="metaDescription" className="input min-h-20" defaultValue={initial.metaDescription} />
            </div>
          </section>

          <div className="glass card flex flex-col gap-3 p-5">
            <SeoPreflight kind="post" />
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button type="submit" className="btn btn-primary">
                {isEdit ? "ذخیره تغییرات" : "افزودن مقاله"}
              </button>
            </div>
          </div>
        </div>

        {/* =========================== ستون پیش‌نمایش =========================== */}
        <aside className={`space-y-3 ${showPreview ? "block" : "hidden @4xl:block"}`}>
          <div className="xl:sticky xl:top-20">
            <div className="glass card max-h-[calc(100vh-6rem)] overflow-y-auto p-5">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <h3 className="text-xs font-bold text-[var(--text-primary)]">پیش‌نمایش زنده</h3>
                <span className="rounded-full bg-[var(--glass-soft-bg)] px-2 py-0.5 text-[10px] text-[var(--text-tertiary)]">
                  همان چیزی که بازدیدکننده می‌بیند
                </span>
              </div>

              <article className="space-y-5">
                <header className="space-y-3">
                  <h1 className="display text-xl leading-9 text-[var(--text-primary)]">
                    {title.trim() || "عنوان مقاله…"}
                  </h1>
                  {excerpt.trim() && (
                    <p className="border-r-2 border-[var(--brand)] pr-3 text-[11px] leading-6 text-[var(--text-secondary)]">
                      {excerpt}
                    </p>
                  )}
                </header>

                {cover && (
                  // eslint-disable-next-line @next/next/no-img-element -- پیش‌نمایش کاور آپلودشده
                  <img
                    src={cover}
                    alt=""
                    className="w-full rounded-lg border border-[var(--border-subtle)] object-cover"
                  />
                )}

                {blocks.length > 0 ? (
                  <BlogContent blocks={blocks} />
                ) : (
                  <p className="rounded-lg border-2 border-dashed border-[var(--input-border)] p-4 text-center text-[11px] text-[var(--text-tertiary)]">
                    با افزودن بلوک‌ها، مقاله همین‌جا ساخته می‌شود.
                  </p>
                )}
              </article>
            </div>
          </div>
        </aside>
      </div>
    </FeedbackForm>
  );
}
