interface Props {
  step: number;
  total: number;
}

export default function WizardProgressBar({ step, total }: Props) {
  const percentage = ((step + 1) / total) * 100;

  return (
    <div className="w-full mb-6">
      <div
        className="bg-base-300 rounded-full overflow-hidden"
        style={{ height: 12 }}
      >
        <div
          className="h-full bg-primary transition-[width] duration-300 ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>
      <p className="text-xs opacity-70 mt-2">
        Step {step + 1} of {total}
      </p>
    </div>
  );
}
