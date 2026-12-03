import { ObjectId } from "mongodb";
import { verifyRenter } from "./verifyRoles.js";

export const addFavoriteRoutes = async (app, db, verifyToken) => {
    const favoritesCollection = db.collection("favorites");
    const equipmentCollection = db.collection("equipment");

    await favoritesCollection.createIndex(
        { userId: 1, equipmentId: 1 },
        { unique: true }
    );

    app.post(
        "/api/favorites/:equipmentId",
        verifyToken,
        verifyRenter,
        async (req, res) => {
            try {
                const id = req.params.equipmentId;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                const equipment = await equipmentCollection.findOne({
                    _id: new ObjectId(id),
                    status: "approved",
                });

                if (!equipment) {
                    return res.status(404).send({
                        message: "This equipment is unavailable or not approved.",
                    });
                }

                await favoritesCollection.insertOne({
                    userId: req.user.id,
                    equipmentId: equipment._id,
                    equipmentName: equipment.name,
                    createdAt: new Date(),
                });

                res.status(201).send({
                    message: "Equipment added to favorites!",
                });
            } catch (error) {
                if (error.code === 11000) {
                    return res.status(409).send({
                        message: "This equipment is already in your favorites.",
                    });
                }

                console.error("Add favorite failed:", error.message);

                res.status(500).send({
                    message: "Unable to save this favorite.",
                });
            }
        }
    );

    app.get(
        "/api/favorites",
        verifyToken,
        verifyRenter,
        async (req, res) => {
            try {
                const favorites = await favoritesCollection
                    .find({ userId: req.user.id })
                    .sort({ createdAt: -1 })
                    .toArray();

                const equipmentIds = favorites.map(
                    (favorite) => favorite.equipmentId
                );

                const equipment = await equipmentCollection
                    .find({
                        _id: { $in: equipmentIds },
                        status: "approved",
                    })
                    .project({
                        name: 1,
                        category: 1,
                        rentalPrice: 1,
                        rentalType: 1,
                        availableQuantity: 1,
                    })
                    .toArray();

                const result = favorites.map((favorite) => {
                    const item = equipment.find(
                        (item) =>
                            item._id.toString() === favorite.equipmentId.toString()
                    );

                    return {
                        _id: favorite._id,
                        equipmentId: favorite.equipmentId,
                        equipmentName: favorite.equipmentName,
                        equipment: item || null,
                    };
                });

                res.set("Cache-Control", "no-store");
                res.send(result);
            } catch (error) {
                console.error("Load favorites failed:", error.message);

                res.status(500).send({
                    message: "Unable to load your favorites.",
                });
            }
        }
    );

    app.delete(
        "/api/favorites/:equipmentId",
        verifyToken,
        verifyRenter,
        async (req, res) => {
            try {
                const id = req.params.equipmentId;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                await favoritesCollection.deleteOne({
                    equipmentId: new ObjectId(id),
                    userId: req.user.id,
                });

                res.send({
                    message: "Equipment removed from favorites.",
                });
            } catch (error) {
                console.error("Remove favorite failed:", error.message);

                res.status(500).send({
                    message: "Unable to remove this favorite.",
                });
            }
        }
    );
};