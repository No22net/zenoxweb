import { permanentRedirect } from "next/navigation";

/** سفارش دیپلوی حذف شد (pivot ۲.۰) — به خدمات زنوکس می‌رود. */
export default function OldDeployPage() {
  permanentRedirect("/services");
}
