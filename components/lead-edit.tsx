"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { Modal } from "./client";
import { Button } from "./ui";
import { EditLeadForm } from "./forms";
import type { Lead, Options } from "@/lib/types";

export function EditLeadButton({ lead, options }: { lead: Lead; options: Options }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Pencil size={15} />Edit</Button>
      {open && (
        <Modal title="Edit lead" onClose={() => setOpen(false)}>
          <EditLeadForm lead={lead} options={options} onSaved={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}