"use client";
import { Button, Card } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Card title="This page could not be loaded">
      <p className="mb-3 text-sm text-slate-600">Something went wrong while loading your data.</p>
      <Button onClick={reset}>Try again</Button>
    </Card>
  );
}
