import { ObjectId } from "mongodb";
import { verifyAdmin } from "./verifyRoles.js";

export const addAdminEquipmentRoutes = (app, db, verifyToken) => {
    const equipmentCollection = db.collection("equipment");

    app.get(
        "/api/admin/equipment",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const status = req.query.status || "all";

                const allowedStatuses = [
                    "all",
                    "pending",
                    "approved",
                    "rejected",
                ];

                if (!allowedStatuses.includes(status)) {
                    return res.status(400).send({
                        message: "Invalid status filter.",
                    });
                }

                const filter = {};

                if (status !== "all") {
                    filter.status = status;
                }

                const equipment = await equipmentCollection
                    .find(filter)
                    .sort({ createdAt: -1 })
                    .toArray();

                res.set("Cache-Control", "no-store");
                res.send(equipment);
            } catch (error) {
                console.error(
                    "Load admin equipment failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to load equipment. Please try again.",
                });
            }
        }
    );

    app.patch(
        "/api/admin/equipment/:id/status",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const id = req.params.id;
                const { status, updatedAt } = req.body || {};

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                if (status !== "approved" && status !== "rejected") {
                    return res.status(400).send({
                        message: "Please choose Approve or Reject.",
                    });
                }

                if (
                    typeof updatedAt !== "string" ||
                    Number.isNaN(new Date(updatedAt).getTime())
                ) {
                    return res.status(400).send({
                        message:
                            "Please refresh the listing before reviewing it.",
                    });
                }

                const result = await equipmentCollection.updateOne(
                    {
                        _id: new ObjectId(id),
                        updatedAt: new Date(updatedAt),

                        // Keep booked or reserved equipment protected.
                        rentalProtected: { $ne: true },
                    },
                    {
                        $set: {
                            status,
                            updatedAt: new Date(),
                        },
                    }
                );

                if (result.matchedCount === 0) {
                    return res.status(409).send({
                        message:
                            "This listing changed, was removed, or is protected by checkout or rental activity. Refresh the list before reviewing it.",
                    });
                }

                res.send({
                    message:
                        status === "approved"
                            ? "Equipment approved successfully!"
                            : "Equipment rejected successfully!",
                });
            } catch (error) {
                console.error(
                    "Review equipment failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to save your decision. Please try again.",
                });
            }
        }
    );
};