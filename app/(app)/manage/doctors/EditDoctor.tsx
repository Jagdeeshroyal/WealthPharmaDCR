'use client';

import { useState } from 'react';
import DoctorForm, { type DoctorValues } from './DoctorForm';

/** EDIT button that opens the doctor form in a popup, pre-filled. */
export default function EditDoctor({ id, values, towns, today }: {
  id: number; values: DoctorValues; towns: { id: number; name: string; district: string }[]; today: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="wp-button ghost sm" onClick={() => setOpen(true)} aria-label={`Edit Dr. ${values.name}`} title="Edit">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`ed-${id}`} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <div className="modal wide">
            <h3 id={`ed-${id}`}>Edit Dr. {values.name}</h3>
            <div className="modal-body">
              <DoctorForm towns={towns} today={today} doctorId={id} initial={values} onCancel={() => setOpen(false)} onSaved={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
