/* Hiển thị phương tiện cùng thao tác sửa và kết thúc đăng ký. */
import { CarFront, Pencil, Trash2 } from "lucide-react";
import type { Vehicle } from "../types";
import { money } from "../lib/format";
import { IconButton, Table } from "./ui";
import { MotorbikeIcon } from "./MotorbikeIcon";

export function VehicleTable({
  vehicles,
  apartmentName,
  onEdit,
  onDelete,
}: {
  vehicles: Vehicle[];
  apartmentName: (id: number) => string;
  onEdit: (vehicle: Vehicle) => void;
  onDelete: (vehicle: Vehicle) => void;
}) {
  return (
    <div className="vehicle-table">
      <Table
        rows={vehicles}
        columns={[
          {
            key: "plate",
            title: "Phương tiện",
            className: "vehicle-main",
            render: (vehicle) => {
              const Icon = vehicle.type === "CAR" ? CarFront : MotorbikeIcon;
              return (
                <div className="cell-with-icon">
                  <span className="table-icon neutral">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{vehicle.plate}</strong>
                    <small>{vehicle.type === "CAR" ? "Ô tô" : "Xe máy"}</small>
                  </div>
                </div>
              );
            },
          },
          {
            key: "owner",
            title: "Chủ xe",
            className: "vehicle-owner",
            render: (vehicle) =>
              vehicle.ownerName ? (
                <strong>{vehicle.ownerName}</strong>
              ) : (
                <span className="vehicle-missing">Chưa cập nhật</span>
              ),
          },
          {
            key: "apartment",
            title: "Căn hộ",
            className: "vehicle-apartment",
            render: (vehicle) => (
              <span className="apartment-chip">
                {apartmentName(vehicle.apartmentId)}
              </span>
            ),
          },
          {
            key: "brand",
            title: "Hãng xe",
            className: "vehicle-brand",
            render: (vehicle) =>
              vehicle.brand || (
                <span className="vehicle-missing">Chưa cập nhật</span>
              ),
          },
          {
            key: "fee",
            title: "Định mức / tháng",
            className: "vehicle-fee align-right",
            render: (vehicle) => (
              <strong>{money(vehicle.type === "CAR" ? 1200000 : 70000)}</strong>
            ),
          },
          {
            key: "actions",
            title: "Thao tác",
            className: "actions-cell",
            render: (vehicle) => (
              <div className="row-actions">
                <IconButton
                  icon={Pencil}
                  label="Chỉnh sửa phương tiện"
                  onClick={() => onEdit(vehicle)}
                />
                <IconButton
                  icon={Trash2}
                  label="Xóa phương tiện"
                  className="delete-action"
                  onClick={() => onDelete(vehicle)}
                />
              </div>
            ),
          },
        ]}
        emptyTitle="Không tìm thấy phương tiện"
      />
    </div>
  );
}
