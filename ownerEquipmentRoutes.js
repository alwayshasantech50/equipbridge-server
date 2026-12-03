import { ObjectId } from "mongodb";
import { verifyOwner } from "./verifyRoles.js";
import { validateEquipment } from "./validateEquipment.js";
import { uploadImage, uploadToImgbb } from "./equipmentRoutes.js";

export const addOwnerEquipmentRoutes = (app, db, verifyToken) => {
    const equipmentCollection = db.collection("equipment");

    app.get(
        "/api/owner/equipment",
        verifyToken,
        verifyOwner,
        async (req, res) => {
            try {
                const equipment = await equipmentCollection
                    .find({
                        ownerId: req.user.id,
                    })
                    .project({
                        name: 1,
                        category: 1,
                        rentalPrice: 1,
                        currency: 1,
                        rentalType: 1,
                        availableQuantity: 1,
                        status: 1,
                        brand: 1,
                        model: 1,
                        createdAt: 1,
                    })
                    .sort({ createdAt: -1 })
                    .toArray();

                res.set("Cache-Control", "no-store");
                res.send(equipment);
            } catch (error) {
                console.error("Load owner equipment failed:", error.message);

                res.status(500).send({
                    message: "Unable to load your equipment.",
                });
            }
        }
    );

    app.get(
        "/api/owner/equipment/:id",
        verifyToken,
        verifyOwner,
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
                    ownerId: req.user.id,
                });

                if (!equipment) {
                    return res.status(404).send({
                        message: "Equipment not found in your listings.",
                    });
                }

                res.set("Cache-Control", "no-store");
                res.send(equipment);
            } catch (error) {
                console.error("Load equipment for editing failed:", error.message);

                res.status(500).send({
                    message: "Unable to load this equipment.",
                });
            }
        }
    );

    app.put(
        "/api/owner/equipment/:id",
        verifyToken,
        verifyOwner,
        uploadImage,
        async (req, res) => {
            try {
                const id = req.params.id;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                const filter = {
                    _id: new ObjectId(id),
                    ownerId: req.user.id,
                };

                const existingEquipment = await equipmentCollection.findOne(filter);

                if (!existingEquipment) {
                    return res.status(404).send({
                        message: "Equipment not found in your listings.",
                    });
                }

                const equipment = req.body || {};
                const errorMessage = validateEquipment(equipment);

                if (errorMessage) {
                    return res.status(400).send({
                        message: errorMessage,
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
                        Math.round(Number(equipment.rentalPrice) * 100) / 100,

                    rentalType: equipment.rentalType,
                    availableQuantity: Number(equipment.availableQuantity),

                    condition: equipment.condition,
                    brand: equipment.brand.trim(),
                    model: equipment.model.trim(),
                    image,
                    terms: equipment.terms.trim(),

                    status: "pending",
                    updatedAt: new Date(),
                };

                const result = await equipmentCollection.updateOne(
                    filter,
                    {
                        $set: updatedEquipment,
                    }
                );

                if (result.matchedCount === 0) {
                    return res.status(404).send({
                        message: "Equipment not found in your listings.",
                    });
                }

                res.send({
                    message: "Equipment updated and submitted for review!",
                });
            } catch (error) {
                console.error("Update equipment failed:", error.message);

                res.status(500).send({
                    message: "Unable to update equipment. Please try again.",
                });
            }
        }
    );

    app.delete(
        "/api/owner/equipment/:id",
        verifyToken,
        verifyOwner,
        async (req, res) => {
            try {
                const id = req.params.id;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                const result = await equipmentCollection.deleteOne({
                    _id: new ObjectId(id),
                    ownerId: req.user.id,
                });

                if (result.deletedCount === 0) {
                    return res.status(404).send({
                        message: "Equipment not found in your listings.",
                    });
                }

                res.send({
                    message: "Equipment deleted successfully.",
                });
            } catch (error) {
                console.error("Delete equipment failed:", error.message);

                res.status(500).send({
                    message: "Unable to delete equipment. Please try again.",
                });
            }
        }
    );
};