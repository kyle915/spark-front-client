import { useEffect, useState } from "react";
import WizardProgressBar from "./WizardProgressBar";

export interface WizardStep {
  title: string;
  description?: string;
  content: React.ReactNode;
  validate?: () => Promise<boolean> | boolean;
}

interface FormWizardProps {
  steps: WizardStep[];
  onSubmit: () => void;
  loadingSubmit?: boolean;
  resetSignal?: number;
}

export default function FormWizard({
  steps,
  onSubmit,
  resetSignal,
  loadingSubmit,
}: FormWizardProps) {
  const [current, setCurrent] = useState(0);
  const total = steps.length;

  useEffect(() => {
    setCurrent(0);
  }, [resetSignal]);

  const next = async () => {
    const validateFn = steps[current].validate;
    if (validateFn) {
      const isValid = await validateFn();
      if (!isValid) return;
    }

    if (current < total - 1) setCurrent(current + 1);
    else onSubmit();
  };

  const prev = () => setCurrent((c) => Math.max(0, c - 1));

  return (
    <div className="w-full max-w-[760px] mx-auto space-y-6">
      <WizardProgressBar step={current} total={total} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] opacity-55 mb-1 tab-num">
            Step {current + 1} of {total}
          </p>
          <h1 className="editorial-serif text-xl sm:text-2xl font-semibold tracking-tight">
            {steps[current].title}
          </h1>
          {steps[current].description && (
            <p className="opacity-65 text-xs sm:text-sm mt-0.5">
              {steps[current].description}
            </p>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 flex-wrap sm:justify-end"
          aria-label={`Step ${current + 1} of ${total}`}
        >
          {steps.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ${
                i === current
                  ? "w-6 bg-primary"
                  : i < current
                    ? "w-2.5 bg-primary/45"
                    : "w-2.5 bg-base-300"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="relative min-h-60 sm:min-h-[300px]">
        <div
          key={current}
          className="spark-wizard-step-enter spark-card p-5 sm:p-6 md:p-8"
        >
          {steps[current].content}
        </div>
      </div>

      <div className="flex justify-between">
        {current > 0 ? (
          <button className="btn btn-outline" onClick={prev}>
            Back
          </button>
        ) : (
          <span />
        )}

        <button
          className="btn btn-primary px-6 sm:px-8"
          onClick={next}
          disabled={loadingSubmit}
        >
          {current === total - 1 ? "Finish" : "Next"}

          {loadingSubmit && (
            <span className="loading loading-spinner ml-2"></span>
          )}
        </button>
      </div>
    </div>
  );
}
