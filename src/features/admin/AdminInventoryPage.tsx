import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, EmptyState, InlineStack, Input, Select, SectionTitle, TextArea } from "@/components/ui";
import { useAdminAssignOrRelease, useAdminProfiles, useAdminUpdateSpot, useAdminInventory } from "@/features/admin/adminHooks";
import { useAuth } from "@/features/auth/AuthProvider";
import type { AdminUpdateParkingSpotInput, ParkingSpot, SpotType } from "@/lib/types";

const emptyForm: AdminUpdateParkingSpotInput = {
  spot_number: "",
  floor: "",
  notes: "",
  spot_type: "general",
  is_active: true,
  reserved_for_user_id: null,
};

function normalizeForm(form: AdminUpdateParkingSpotInput): AdminUpdateParkingSpotInput {
  if (form.spot_type === "general" || form.spot_type === "inactive") {
    return { ...form, reserved_for_user_id: null };
  }
  return form;
}

export function AdminInventoryPage() {
  const { sessionProfile } = useAuth();
  const inventoryQuery = useAdminInventory();
  const profilesQuery = useAdminProfiles();
  const updateSpot = useAdminUpdateSpot();
  const assignOrRelease = useAdminAssignOrRelease();
  const [form, setForm] = useState<AdminUpdateParkingSpotInput>(emptyForm);
  const [editingSpot, setEditingSpot] = useState<ParkingSpot | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const profiles = profilesQuery.data ?? [];
  const inventory = useMemo(() => inventoryQuery.data ?? [], [inventoryQuery.data]);

  useEffect(() => {
    if (!editingSpot) {
      return;
    }
    setForm({
      id: editingSpot.id,
      spot_number: editingSpot.spot_number,
      floor: editingSpot.floor,
      notes: editingSpot.notes,
      spot_type: editingSpot.spot_type,
      is_active: editingSpot.is_active,
      reserved_for_user_id: editingSpot.reserved_for_user_id,
    });
  }, [editingSpot]);

  const clearForm = () => {
    setEditingSpot(null);
    setForm(emptyForm);
  };

  const saveSpot = async () => {
    setMessage(null);
    try {
      const saved = await updateSpot.mutateAsync(normalizeForm(form));
      setMessage(editingSpot ? `Puesto ${saved.spot_number} actualizado.` : `Puesto ${saved.spot_number} creado.`);
      clearForm();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el puesto.");
    }
  };

  const handleAssignOrRelease = async (spot: ParkingSpot, reservedForUserId: string | null) => {
    setMessage(null);
    try {
      await assignOrRelease.mutateAsync({ spot_id: spot.id, reserved_for_user_id: reservedForUserId });
      setMessage(reservedForUserId ? "Puesto exclusivo asignado." : "Puesto exclusivo liberado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo actualizar la asignación.");
    }
  };

  const canEdit = sessionProfile?.profile.app_role !== "employee";

  if (!canEdit) {
    return <EmptyState title="Sin acceso" description="La administración de inventario está reservada para admin y secretary." />;
  }

  return (
    <div className="page-stack">
      <SectionTitle
        eyebrow="Admin inventory"
        title="Inventario, clasificación y asignación de puestos"
        description="El backend debería bloquear reclass de exclusivos o inactivos cuando hay reservas futuras activas."
      />

      <Card title={editingSpot ? "Editar puesto" : "Crear puesto"} subtitle="CRUD básico del inventario">
        <div className="form-grid form-grid--inventory">
          <Input
            label="Número de puesto"
            value={form.spot_number}
            onChange={(event) => setForm((current) => ({ ...current, spot_number: event.target.value }))}
          />
          <Input
            label="Piso"
            value={form.floor ?? ""}
            onChange={(event) => setForm((current) => ({ ...current, floor: event.target.value }))}
          />
          <Select
            label="Tipo"
            value={form.spot_type}
            onChange={(event) =>
              setForm((current) => {
                const nextType = event.target.value as SpotType;
                return {
                  ...current,
                  spot_type: nextType,
                  reserved_for_user_id: nextType === "exclusive" ? current.reserved_for_user_id : null,
                };
              })
            }
          >
            <option value="general">general</option>
            <option value="exclusive">exclusive</option>
            <option value="inactive">inactive</option>
          </Select>
          <Select
            label="Asignado a"
            value={form.reserved_for_user_id ?? ""}
            onChange={(event) => setForm((current) => ({ ...current, reserved_for_user_id: event.target.value || null }))}
            disabled={form.spot_type !== "exclusive"}
          >
            <option value="">Sin asignar</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.full_name} · {profile.app_role}
              </option>
            ))}
          </Select>
          <TextArea
            label="Notas"
            value={form.notes ?? ""}
            onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
          />

          <label className="field field--checkbox">
            <span className="field__label">Activo</span>
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))}
            />
          </label>
        </div>

        <div className="form-actions">
          <Button disabled={updateSpot.isPending} onClick={() => void saveSpot()}>
            {editingSpot ? "Guardar cambios" : "Crear puesto"}
          </Button>
          <Button variant="secondary" onClick={clearForm}>
            Limpiar
          </Button>
        </div>

        {message ? <div className="banner">{message}</div> : null}
      </Card>

      <Card title="Inventory list" subtitle="General, exclusive e inactive puestos">
        {inventoryQuery.isLoading ? <div className="page-state">Loading inventory...</div> : null}
        {inventory.length === 0 ? (
          <EmptyState title="Sin inventario" description="Crea el primer puesto para empezar a operar." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Puesto</th>
                  <th>Piso</th>
                  <th>Tipo</th>
                  <th>Estado</th>
                  <th>Asignado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {inventory.map((spot) => {
                  const owner = profiles.find((profile) => profile.id === spot.reserved_for_user_id);
                  return (
                    <tr key={spot.id}>
                      <td>{spot.spot_number}</td>
                      <td>{spot.floor ?? "—"}</td>
                      <td>
                        <Badge tone={spot.spot_type === "general" ? "success" : spot.spot_type === "exclusive" ? "info" : "danger"}>
                          {spot.spot_type}
                        </Badge>
                      </td>
                      <td>{spot.is_active ? <Badge tone="success">active</Badge> : <Badge tone="neutral">inactive</Badge>}</td>
                      <td>{owner ? owner.full_name : "—"}</td>
                      <td>
                        <InlineStack>
                          <Button variant="secondary" onClick={() => setEditingSpot(spot)}>
                            Editar
                          </Button>
                          {spot.spot_type === "exclusive" ? (
                            spot.reserved_for_user_id ? (
                              <Button variant="danger" onClick={() => void handleAssignOrRelease(spot, null)}>
                                Liberar
                              </Button>
                            ) : (
                              <Button variant="secondary" onClick={() => void handleAssignOrRelease(spot, profiles[0]?.id ?? null)}>
                                Asignar demo
                              </Button>
                            )
                          ) : null}
                        </InlineStack>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
