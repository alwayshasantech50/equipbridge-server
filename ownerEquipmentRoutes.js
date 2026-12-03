import { verifyOwner } from "./verifyRoles.js";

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
                    message: "Unable to load your equipment. Please try again.",
                });
            }
        }
    );
};