"use client";

import { useState } from "react";
import { AddressInput } from "@/components/address-input";
import { Field, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";
import { roleLabel, roles, type Role } from "@/lib/labels";

/**
 * Role and what depends on it: band members need a phone number and a home address (pick-ups and
 * departure times are planned from it); crew / guests don't, so their stars go away.
 */
export function RoleFields({
  role: initialRole,
  comesByDefault,
  phone,
  address,
  lat,
  lng,
  googleEnabled,
}: {
  role: Role;
  /** crew only: added to new events by default */
  comesByDefault: boolean;
  phone: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  googleEnabled: boolean;
}) {
  const [role, setRole] = useState<Role>(initialRole);
  const member = role === "member";
  return (
    <>
      <Field label="Szerep" htmlFor="role" hint="Csak tagoknak lehet autója, és ők jelennek meg a „Ki vagy?” listában.">
        <NativeSelect id="role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {roles.map((r) => (
            <option key={r} value={r}>{roleLabel[r]}</option>
          ))}
        </NativeSelect>
      </Field>
      {/* Members always come to new events (someone who leaves is deleted); crew only when ticked. */}
      {!member && (
        <label className="-mt-1 flex items-center gap-2 text-sm" data-testid="comes-by-default">
          <input type="checkbox" name="comesByDefault" defaultChecked={comesByDefault} className="size-4 accent-amber-600" />
          Alapból jön az új eseményekre
        </label>
      )}
      <Field label="Telefon" htmlFor="phone" required={member}>
        <Input id="phone" name="phone" type="tel" defaultValue={phone} required={member} />
      </Field>
      <Field label="Lakcím" htmlFor="address" required={member} hint="Ebből számoljuk az indulási időt és a felvételi pontot.">
        <AddressInput defaultAddress={address} defaultLat={lat} defaultLng={lng} googleEnabled={googleEnabled} required={member} />
      </Field>
    </>
  );
}
