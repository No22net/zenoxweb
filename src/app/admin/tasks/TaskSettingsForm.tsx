import { updateTaskSettingsAction } from "@/app/actions/tasks";
import type { Settings } from "@/lib/settings";
import FeedbackForm from "@/components/admin/FeedbackForm";

/** تنظیمات ماژول تسک‌ها — فقط مالک. بخش‌های ویو مشترک نیستند چون حساس‌اند. */
export default function TaskSettingsForm({ settings }: { settings: Settings }) {
  return (
    <div className="glass card space-y-4 p-6">
      <div>
        <h2 className="text-sm font-black text-[var(--text-primary)]">تنظیمات ماژول تسک‌ها</h2>
        <p className="mt-1 text-xs text-[var(--text-tertiary)]">این بخش فقط برای مالک سایت قابل تغییر است.</p>
      </div>

      <FeedbackForm action={updateTaskSettingsAction} label="ذخیره تنظیمات تسک‌ها" className="grid gap-4 @3xl:grid-cols-2">
        <div className="flex items-center gap-2 @3xl:col-span-2">
          <input
            type="checkbox"
            id="taskAutoOrderImportEnabled"
            name="taskAutoOrderImportEnabled"
            defaultChecked={settings.taskAutoOrderImportEnabled}
            className="h-4 w-4"
          />
          <label htmlFor="taskAutoOrderImportEnabled" className="text-xs font-bold text-[var(--text-primary)]">
            ساخت خودکار تسک از سفارش‌ها، تیکت‌ها، چت‌ها و مشاوره‌های تازه فعال باشد
          </label>
        </div>

        <div>
          <label className="label">اولویت پیش‌فرض تسک‌های جدید</label>
          <input
            name="taskDefaultPriority"
            type="number"
            defaultValue={settings.taskDefaultPriority}
            className="input"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="taskManualCreationEnabled"
            name="taskManualCreationEnabled"
            defaultChecked={settings.taskManualCreationEnabled}
            className="h-4 w-4"
          />
          <label htmlFor="taskManualCreationEnabled" className="text-xs font-bold text-[var(--text-primary)]">
            ساخت تسک دستی توسط ادمین‌ها مجاز باشد
          </label>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="taskAdminCancelEnabled"
            name="taskAdminCancelEnabled"
            defaultChecked={settings.taskAdminCancelEnabled}
            className="h-4 w-4"
          />
          <label htmlFor="taskAdminCancelEnabled" className="text-xs font-bold text-[var(--text-primary)]">
            لغو تسک توسط ادمین‌های عادی مجاز باشد
          </label>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="taskReopenCompletedEnabled"
            name="taskReopenCompletedEnabled"
            defaultChecked={settings.taskReopenCompletedEnabled}
            className="h-4 w-4"
          />
          <label htmlFor="taskReopenCompletedEnabled" className="text-xs font-bold text-[var(--text-primary)]">
            بازگشایی تسک‌های انجام‌شده/لغوشده مجاز باشد (فقط توسط مالک)
          </label>
        </div>

        <div className="@3xl:col-span-2">
          <button type="submit" className="btn btn-primary">
            ذخیره تنظیمات
          </button>
        </div>
      </FeedbackForm>
    </div>
  );
}
