import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import type { Manager } from "./fieldMarketingTypes";
import {
  TIME_OPTIONS,
  isStaffedActivity,
  showsCans,
  showsDays,
  showsPours,
} from "./fieldMarketingRules";
import { PLAN_ACTIVITIES, SUPPORT_TYPES, type PlanFormState } from "./fieldMarketingForm";

const LABEL_TEXT_CLASS = "block text-xs font-medium text-spark-secondary";
const FIELD_INPUT_CLASS =
  "w-full rounded-lg border border-spark-border bg-spark-surface text-spark-text placeholder:text-spark-meta px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20 disabled:opacity-50 disabled:cursor-not-allowed";
const FIELD_SELECT_CLASS =
  "w-full rounded-lg border border-spark-border bg-spark-surface text-spark-text px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20 disabled:opacity-50 disabled:cursor-not-allowed";
const FIELD_TEXTAREA_CLASS =
  "w-full rounded-lg border border-spark-border bg-spark-surface text-spark-text placeholder:text-spark-meta px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20 disabled:opacity-50 disabled:cursor-not-allowed";
const CHECKBOX_CLASS =
  "h-4 w-4 rounded border border-spark-border accent-[var(--spark-lime)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20";

type Props = {
  form: PlanFormState;
  onChange: (next: PlanFormState) => void;
  managers: Manager[];
  skuOptions: string[];
  editing: boolean;
  saving: boolean;
  error: string;
  onSave: (submit: boolean) => void;
  onCancel: () => void;
};

export default function FieldMarketingPlanForm({
  form,
  onChange,
  managers,
  skuOptions,
  editing,
  saving,
  error,
  onSave,
  onCancel,
}: Props) {
  const { activity } = form;
  const staffed = isStaffedActivity(activity);
  const showSkus = staffed || activity === "product_seeding";
  const set = (patch: Partial<PlanFormState>) => onChange({ ...form, ...patch });

  return (
    <section className="spark-card p-5 space-y-4">
      <p className="label-mini text-spark-meta">
        {editing ? `Edit · ${form.name || "plan"}` : "Add to plan"}
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="text-sm space-y-1.5">
          <span className={LABEL_TEXT_CLASS}>Market / RMM</span>
          <select
            className={FIELD_SELECT_CLASS}
            value={form.market}
            onChange={(e) => set({ market: e.target.value })}
          >
            {managers.map((manager) => (
              <option key={manager.market} value={manager.market}>
                {manager.marketLabel} · {manager.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm space-y-1.5">
          <span className={LABEL_TEXT_CLASS}>Activity</span>
          <select
            className={FIELD_SELECT_CLASS}
            value={form.activity}
            onChange={(e) => set({ activity: e.target.value })}
          >
            {PLAN_ACTIVITIES.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm space-y-1.5">
          <span className={LABEL_TEXT_CLASS}>Name</span>
          <input
            className={FIELD_INPUT_CLASS}
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Wynwood product drop"
          />
        </label>
        <label className="text-sm space-y-1.5">
          <span className={LABEL_TEXT_CLASS}>Date</span>
          <input
            type="date"
            className={FIELD_INPUT_CLASS}
            value={form.startsOn}
            onChange={(e) => set({ startsOn: e.target.value })}
          />
        </label>
        {staffed ? (
          <>
            <label className="text-sm space-y-1.5">
              <span className={LABEL_TEXT_CLASS}>Start time</span>
              <select
                className={FIELD_SELECT_CLASS}
                value={form.startTime}
                onChange={(e) => set({ startTime: e.target.value })}
              >
                <option value="">Not set</option>
                {TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm space-y-1.5">
              <span className={LABEL_TEXT_CLASS}>End time</span>
              <select
                className={FIELD_SELECT_CLASS}
                value={form.endTime}
                disabled={!form.startTime}
                onChange={(e) => set({ endTime: e.target.value })}
              >
                <option value="">Not set</option>
                {TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
        {showsDays(activity) ? (
          <label className="text-sm space-y-1.5">
            <span className={LABEL_TEXT_CLASS}>Days</span>
            <input
              inputMode="numeric"
              className={`${FIELD_INPUT_CLASS} tab-num`}
              value={form.days}
              onChange={(e) => set({ days: e.target.value })}
            />
          </label>
        ) : null}
        {showsDays(activity) ? (
          <label className="text-sm flex items-center gap-2 self-end pb-1.5 cursor-pointer">
            <input
              type="checkbox"
              className={CHECKBOX_CLASS}
              checked={form.setupDay}
              onChange={(e) => set({ setupDay: e.target.checked })}
            />
            <span className="text-xs text-spark-text">
              Setup / load-in day{" "}
              <span className="text-spark-meta">(doesn't count as an event day)</span>
            </span>
          </label>
        ) : null}
        {staffed ? (
          <label className="text-sm space-y-1.5">
            <span className={LABEL_TEXT_CLASS}>
              Sampling format{activity === "guerilla" ? "" : " (optional)"}
            </span>
            <select
              className={FIELD_SELECT_CLASS}
              value={form.samplingFormat}
              onChange={(e) => set({ samplingFormat: e.target.value })}
            >
              <option value="">{activity === "guerilla" ? "Pick one" : "Not set"}</option>
              <option value="full_can">Full can</option>
              <option value="pour">4oz pour</option>
            </select>
          </label>
        ) : null}
        {activity === "sales_support" ? (
          <label className="text-sm space-y-1.5">
            <span className={LABEL_TEXT_CLASS}>Sales support</span>
            <select
              className={FIELD_SELECT_CLASS}
              value={form.supportType}
              onChange={(e) => set({ supportType: e.target.value })}
            >
              {SUPPORT_TYPES.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {activity === "sales_support" && form.supportType === "other" ? (
          <label className="text-sm space-y-1.5">
            <span className={LABEL_TEXT_CLASS}>What kind</span>
            <input
              className={FIELD_INPUT_CLASS}
              value={form.supportOther}
              onChange={(e) => set({ supportOther: e.target.value })}
            />
          </label>
        ) : null}
        <label className="text-sm space-y-1.5 md:col-span-2">
          <span className={LABEL_TEXT_CLASS}>Address</span>
          <input
            className={FIELD_INPUT_CLASS}
            value={form.address}
            onChange={(e) => set({ address: e.target.value })}
            placeholder="Required before Ignite can execute"
          />
        </label>
        {showSkus ? (
          <fieldset className="text-sm space-y-1.5 md:col-span-2">
            <legend className={LABEL_TEXT_CLASS}>SKUs</legend>
            {skuOptions.length === 0 ? (
              <p className="text-xs text-spark-meta">
                Black Cherry 10mg, Strawberry Lemonade 10mg, Watermelon Limeade 10mg,
                and Nonactive are not in the Torch catalog yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {skuOptions.map((name) => {
                  const on = form.skuNames.includes(name);
                  return (
                    <label
                      key={name}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition ${
                        on
                          ? "border-spark-text/40 bg-spark-surface-2 text-spark-text font-medium"
                          : "border-spark-border bg-spark-surface text-spark-secondary hover:text-spark-text"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className={CHECKBOX_CLASS}
                        checked={on}
                        onChange={() =>
                          set({
                            skuNames: on
                              ? form.skuNames.filter((sku) => sku !== name)
                              : [...form.skuNames, name],
                          })
                        }
                      />
                      <span>{name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>
        ) : null}
        {staffed ? (
          <label className="text-sm space-y-1.5">
            <span className={LABEL_TEXT_CLASS}>Need field support?</span>
            <select
              className={FIELD_SELECT_CLASS}
              value={form.needsFieldSupport ? "yes" : "no"}
              onChange={(e) => set({ needsFieldSupport: e.target.value === "yes" })}
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
          </label>
        ) : null}
        {staffed && form.needsFieldSupport ? (
          <>
            <label className="text-sm space-y-1.5">
              <span className={LABEL_TEXT_CLASS}>Brand ambassadors</span>
              <input
                inputMode="numeric"
                className={`${FIELD_INPUT_CLASS} tab-num`}
                value={form.ambassadorCount}
                onChange={(e) => set({ ambassadorCount: e.target.value })}
              />
            </label>
            <label className="text-sm space-y-1.5 md:col-span-2">
              <span className={LABEL_TEXT_CLASS}>Scope</span>
              <input
                className={FIELD_INPUT_CLASS}
                value={form.supportScope}
                onChange={(e) => set({ supportScope: e.target.value })}
                placeholder="What you need on site"
              />
            </label>
          </>
        ) : null}
        {showsCans(activity) ? (
          <label className="text-sm space-y-1.5">
            <span className={LABEL_TEXT_CLASS}>Planned full cans</span>
            <input
              inputMode="numeric"
              className={`${FIELD_INPUT_CLASS} tab-num`}
              value={form.plannedFullCans}
              onChange={(e) => set({ plannedFullCans: e.target.value })}
              placeholder="Blank = not forecast"
            />
          </label>
        ) : null}
        {showsPours(activity) ? (
          <label className="text-sm space-y-1.5">
            <span className={LABEL_TEXT_CLASS}>Planned 4oz pours</span>
            <input
              inputMode="numeric"
              className={`${FIELD_INPUT_CLASS} tab-num`}
              value={form.plannedPourSamples}
              onChange={(e) => set({ plannedPourSamples: e.target.value })}
              placeholder="Blank = not forecast"
            />
          </label>
        ) : null}
        <label className="text-sm space-y-1.5">
          <span className={LABEL_TEXT_CLASS}>Planned emails</span>
          <input
            inputMode="numeric"
            className={`${FIELD_INPUT_CLASS} tab-num`}
            value={form.plannedEmails}
            onChange={(e) => set({ plannedEmails: e.target.value })}
            placeholder="Blank = not forecast"
          />
        </label>
        <label className="text-sm space-y-1.5 md:col-span-2 xl:col-span-4">
          <span className={LABEL_TEXT_CLASS}>Notes</span>
          <textarea
            className={FIELD_TEXTAREA_CLASS}
            rows={2}
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </label>
      </div>
      {error ? (
        <p className="text-sm font-medium text-spark-orange" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <SparkGhostButton
          disabled={saving}
          onClick={() => onSave(false)}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20"
        >
          {editing ? "Save changes" : "Save draft"}
        </SparkGhostButton>
        <SparkPrimaryButton
          disabled={saving}
          onClick={() => onSave(true)}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20"
        >
          Save + book with Ignite
        </SparkPrimaryButton>
        {editing ? (
          <SparkGhostButton
            disabled={saving}
            onClick={onCancel}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20"
          >
            Cancel
          </SparkGhostButton>
        ) : null}
      </div>
    </section>
  );
}
