/**
 * رندر متن بلند صفحات حقوقی — نسخه ۳.۶
 *
 * قالب متن ساده است و از پنل قابل‌ویرایش:
 *   • خطی که با «## » شروع شود → تیتر بخش
 *   • بلوک‌های جدا‌شده با خط خالی → پاراگراف
 * هیچ HTML خامی از پنل اجرا نمی‌شود (بدون dangerouslySetInnerHTML)؛ پس حتی
 * اگر متن از پنل تغییر کند، امکان تزریق اسکریپت وجود ندارد.
 */
export default function LegalBody({ body }: { body: string }) {
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4">
      {blocks.map((block, index) => {
        if (block.startsWith("## ")) {
          return (
            <h2 key={index} className="display pt-3 text-lg text-[var(--text-primary)]">
              {block.slice(3).trim()}
            </h2>
          );
        }
        return (
          <p key={index} className="whitespace-pre-line text-sm leading-8 text-[var(--text-secondary)]">
            {block}
          </p>
        );
      })}
    </div>
  );
}
