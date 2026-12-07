import { permanentRedirect } from "next/navigation";

/** سبد خرید حذف شده — خرید آنلاین در مفهوم استودیو جایی ندارد؛ به مشاوره هدایت شود. */
export default function CartRedirectPage() {
  permanentRedirect("/consultation");
}
