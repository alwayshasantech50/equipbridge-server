import { ObjectId } from "mongodb";
import { verifyAdmin } from "./verifyRoles.js";
import { validateEquipment } from "./validateEquipment.js";
import { uploadImage, uploadToImgbb } from "./equipmentRoutes.js";

export const addAdminEquipmentManageRoutes = (
    app,
    db,
    verifyToken
) => {
    const equipmentCollection = db.collection("equipment");

    app.get(
        "/api/admin/equipment/:id",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const id = req.params.id;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                const equipment = await equipmentCollection.findOne({
                    _id: new ObjectId(id),
                });

                if (!equipment) {
                    return res.status(404).send({
                        message: "Equipment not found.",
                    });
                }

                res.set("Cache-Control", "no-store");
                res.send(equipment);
            } catch (error) {
                console.error(
                    "Load admin equipment failed:",
                    error.message
                );

                res.status(500).send({
                    message: "Unable to load this equipment.",
                });
            }
        }
    );

    app.put(
        "/api/admin/equipment/:id",
        verifyToken,
        verifyAdmin,
        uploadImage,
        async (req, res) => {
            try {
                const id = req.params.id;
                const equipment = req.body || {};

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                const errorMessage = validateEquipment(equipment);

                if (errorMessage) {
                    return res.status(400).send({
                        message: errorMessage,
                    });
                }

                if (
                    typeof equipment.updatedAt !== "string" ||
                    Number.isNaN(
                        new Date(equipment.updatedAt).getTime()
                    )
                ) {
                    return res.status(400).send({
                        message:
                            "Please reload the listing before editing.",
                    });
                }

                const filter = {
                    _id: new ObjectId(id),
                    updatedAt: new Date(equipment.updatedAt),
                };

                const existingEquipment =
                    await equipmentCollection.findOne(filter);

                if (!existingEquipment) {
                    return res.status(409).send({
                        message:
                            "This listing changed or was removed. Reload the page before editing.",
                    });
                }

                if (existingEquipment.rentalProtected === true) {
                    return res.status(409).send({
                        message:
                            "This equipment has checkout or rental activity and cannot be edited.",
                    });
                }

                let image = existingEquipment.image;

                if (req.file) {
                    image = await uploadToImgbb(req.file);
                }

                const updatedEquipment = {
                    name: equipment.name.trim(),
                    description: equipment.description.trim(),
                    category: equipment.category,
                    location: equipment.location.trim(),

                    rentalPrice:
                        Math.round(Number(equipment.rentalPrice) * 100) /
                        100,

                    rentalType: equipment.rentalType,
                    availableQuantity: Number(
                        equipment.availableQuantity
                    ),

                    condition: equipment.condition,
                    brand: equipment.brand.trim(),
                    model: equipment.model.trim(),
                    image,
                    terms: equipment.terms.trim(),

                    status: "pending",
                    updatedAt: new Date(),
                };

                const result = await equipmentCollection.updateOne(
                    {
                        ...filter,

                        // Recheck protection when the update happens.
                        rentalProtected: { $ne: true },
                    },
                    {
                        $set: updatedEquipment,
                    }
                );

                if (result.matchedCount === 0) {
                    return res.status(409).send({
                        message:
                            "This listing changed, was removed, or became protected during editing. Reload the page.",
                    });
                }

                res.send({
                    message:
                        "Equipment updated. Its status is now Pending.",
                });
            } catch (error) {
                console.error(
                    "Admin equipment update failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to update equipment. Please try again.",
                });
            }
        }
    );

    app.delete(
        "/api/admin/equipment/:id",
        verifyToken,
        verifyAdmin,
        async (req, res) => {
            try {
                const id = req.params.id;
                const { updatedAt } = req.body || {};

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                if (
                    typeof updatedAt !== "string" ||
                    Number.isNaN(new Date(updatedAt).getTime())
                ) {
                    return res.status(400).send({
                        message:
                            "Please refresh the list before deleting.",
                    });
                }

                const result = await equipmentCollection.deleteOne({
                    _id: new ObjectId(id),
                    updatedAt: new Date(updatedAt),

                    // Protected equipment cannot be deleted.
                    rentalProtected: { $ne: true },
                });

                if (result.deletedCount === 0) {
                    return res.status(409).send({
                        message:
                            "This listing changed, was removed, or is protected by checkout or rental activity. Refresh the list before deleting.",
                    });
                }

                res.send({
                    message: "Equipment deleted successfully.",
                });
            } catch (error) {
                console.error(
                    "Admin equipment deletion failed:",
                    error.message
                );

                res.status(500).send({
                    message:
                        "Unable to delete equipment. Please try again.",
                });
            }
        }
    );
};