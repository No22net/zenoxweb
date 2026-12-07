import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ServicePageTemplate from "@/components/service-page/ServicePageTemplate";
import { getPublishedPortfolioLite } from "@/lib/queries-v2";
import { buildPageMetadata } from "@/lib/seo";
import { parseSeoPages, type SeoPageKey } from "@/lib/seo-pages";
import {
  SERVICE_PAGE_IDS,
  SERVICE_PORTFOLIO_KINDS,
  parseServicePages,
  servicePageById,
  type ServicePageId,
} from "@/lib/service-pages";
import { getSettings } from "@/lib/settings";

/**
 * صفحات تخصصی خدمات — نسخه ۴.۰.۰ (فاز ۱)
 *
 * یک روت داینامیک با `generateStaticParams` برای شش خدمت؛ هر مسیر در build
 * تولید می‌شود (مثل بقیه‌ی صفحات محتوایی) و slug ناشناس مستقیم ۴۰۴ می‌شود.
 *
 * متادیتا: مقدار ذخیره‌شده در پنل سئو اولویت دارد؛ اگر مالک برای آن صفحه
 * مقداری نگذاشته باشد، عنوان/توضیح اختصاصی خود خدمت (که از پنل «صفحات خدمات»
 * ویرایش می‌شود) استفاده می‌شود. canonical همیشه خودارجاع است.
 */

const SEO_KEY: Record<ServicePageId, SeoPageKey> = {
  "web-design": "serviceWebDesign",
  seo: "serviceSeo",
  "brand-identity": "serviceBrand",
  banner: "serviceBanner",
  automation: "serviceAutomation",
  support: "serviceSupport",
};

export function generateStaticParams() {
  return SERVICE_PAGE_IDS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const settings = await getSettings();
  const pages = parseServicePages(settings.servicePages);
  const page = servicePageById(pages, slug);
  if (!page) return {};

  const seoKey = SEO_KEY[page.id];
  const base = buildPageMetadata(seoKey, settings);
  const saved = parseSeoPages(settings.seoPages)[seoKey] ?? {};
  // base.title/description در نوع Metadata می‌توانند شیء یا null باشند؛ این‌جا
  // فقط رشته‌ی نهایی لازم است، پس نوع را صریح باریک می‌کنیم.
  const savedTitle = typeof base.title === "string" ? base.title : page.seoTitle;
  const savedDescription =
    typeof base.description === "string" ? base.description : page.seoDescription;
  const title = saved.title?.trim() ? savedTitle : page.seoTitle;
  const description = saved.description?.trim() ? savedDescription : page.seoDescription;

  return {
    ...base,
    title,
    description,
    alternates: { canonical: page.path },
    openGraph: {
      ...base.openGraph,
      title,
      description,
      url: page.path,
    },
  };
}

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const settings = await getSettings();
  const pages = parseServicePages(settings.servicePages);
  const page = servicePageById(pages, slug);
  if (!page) notFound();

  const kinds = SERVICE_PORTFOLIO_KINDS[page.id];
  const portfolio = kinds.length
    ? (await getPublishedPortfolioLite())
        .filter((item) => kinds.includes(item.kind))
        .slice(0, 3)
        .map((item) => ({
          id: item.id,
          slug: item.slug,
          title: item.title,
          summary: item.summary,
          coverImage: item.coverImage,
          kind: item.kind,
        }))
    : [];

  const related = page.related
    .map((id) => servicePageById(pages, id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <ServicePageTemplate
      page={page}
      related={related}
      portfolio={portfolio}
      siteName={settings.siteName || "زنوکس وب"}
    />
  );
}
