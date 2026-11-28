import { SparkWorkingIndicator } from "@/motion/SparkWorkingIndicator";

const Loading = () => (
  <div className="flex justify-center py-10">
    <SparkWorkingIndicator label="Loading" delayMs={180} />
  </div>
);

export default Loading;
