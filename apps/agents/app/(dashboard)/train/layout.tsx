import TrainWorkspace from "@/components/site/TrainWorkspace";

export default function TrainLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <TrainWorkspace>{children}</TrainWorkspace>;
}
