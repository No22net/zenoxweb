import { permanentRedirect } from "next/navigation";

/** فروشگاه قالب حذف شد (pivot ۲.۰) — بازدیدهای قدیمی به نمونه‌کارها می‌روند. */
export default function OldShopPage() {
  permanentRedirect("/ideas");
}
