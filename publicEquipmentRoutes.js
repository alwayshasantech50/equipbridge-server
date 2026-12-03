import { ObjectId } from "mongodb";

const categories = [
    "Construction Equipment",
    "Photography Equipment",
    "Vehicles & Transportation",
    "Agriculture Equipment",
    "Electronics",
    "Event Equipment",
];

export const addPublicEquipmentRoutes = (app, db, verifyToken) => {
    const equipmentCollection = db.collection("equipment");

    app.get("/api/equipment", async (req, res) => {
        try {
            const {
                search = "",
                category = "",
                rentalType = "",
                minPrice = "",
                maxPrice = "",
                availability = "",
                sort = "recent",
                limit = "",
            } = req.query;

            const values = [
                search,
                category,
                rentalType,
                minPrice,
                maxPrice,
                availability,
                sort,
                limit,
            ];

            if (values.some((value) => typeof value !== "string")) {
                return res.status(400).send({
                    message: "Invalid filter values.",
                });
            }

            if (search.trim().length > 80) {
                return res.status(400).send({
                    message: "Search cannot exceed 80 characters.",
                });
            }

            if (category && !categories.includes(category)) {
                return res.status(400).send({
                    message: "Invalid equipment category.",
                });
            }

            if (
                rentalType &&
                !["Daily", "Weekly", "Monthly"].includes(rentalType)
            ) {
                return res.status(400).send({
                    message: "Invalid rental type.",
                });
            }

            if (
                !["", "available", "unavailable"].includes(availability)
            ) {
                return res.status(400).send({
                    message: "Invalid availability filter.",
                });
            }

            if (!["recent", "price-asc", "price-desc"].includes(sort)) {
                return res.status(400).send({
                    message: "Invalid sorting option.",
                });
            }

            if (limit !== "" && limit !== "6") {
                return res.status(400).send({
                    message: "Invalid equipment limit.",
                });
            }

            const minimum = Number(minPrice);
            const maximum = Number(maxPrice);

            if (
                (minPrice !== "" &&
                    (!Number.isFinite(minimum) || minimum < 0)) ||
                (maxPrice !== "" &&
                    (!Number.isFinite(maximum) || maximum < 0))
            ) {
                return res.status(400).send({
                    message: "Please enter valid non-negative prices.",
                });
            }

            if (
                minPrice !== "" &&
                maxPrice !== "" &&
                minimum > maximum
            ) {
                return res.status(400).send({
                    message: "Minimum price cannot exceed maximum price.",
                });
            }

            const filter = {
                status: "approved",
            };

            if (search.trim()) {
                // Treat punctuation as normal search text.
                const searchText = search
                    .trim()
                    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

                filter.$or = [
                    { name: { $regex: searchText, $options: "i" } },
                    { location: { $regex: searchText, $options: "i" } },
                    { category: { $regex: searchText, $options: "i" } },
                ];
            }

            if (category) {
                filter.category = category;
            }

            if (rentalType) {
                filter.rentalType = rentalType;
            }

            if (minPrice !== "" || maxPrice !== "") {
                filter.rentalPrice = {};

                if (minPrice !== "") {
                    filter.rentalPrice.$gte = minimum;
                }

                if (maxPrice !== "") {
                    filter.rentalPrice.$lte = maximum;
                }
            }

            if (availability === "available") {
                filter.availableQuantity = { $gt: 0 };
            }

            if (availability === "unavailable") {
                filter.availableQuantity = { $lte: 0 };
            }

            const sorting = {
                recent: { createdAt: -1, _id: -1 },
                "price-asc": { rentalPrice: 1, _id: 1 },
                "price-desc": { rentalPrice: -1, _id: -1 },
            };

            let query = equipmentCollection
                .find(filter)
                .project({
                    name: 1,
                    category: 1,
                    image: 1,
                    location: 1,
                    rentalPrice: 1,
                    currency: 1,
                    rentalType: 1,
                    availableQuantity: 1,
                    createdAt: 1,
                })
                .sort(sorting[sort]);

            if (limit === "6") {
                query = query.limit(6);
            }

            const equipment = await query.toArray();

            res.set("Cache-Control", "no-store");
            res.send(equipment);
        } catch (error) {
            console.error("Load catalogue failed:", error.message);

            res.status(500).send({
                message: "Unable to load equipment. Please try again.",
            });
        }
    });

    app.get("/api/equipment/:id", verifyToken, async (req, res) => {
        try {
            const id = req.params.id;

            if (!ObjectId.isValid(id)) {
                return res.status(400).send({
                    message: "Invalid equipment ID.",
                });
            }

            const equipment = await equipmentCollection.findOne(
                {
                    _id: new ObjectId(id),
                    status: "approved",
                },
                {
                    projection: {
                        name: 1,
                        description: 1,
                        category: 1,
                        location: 1,
                        rentalPrice: 1,
                        currency: 1,
                        rentalType: 1,
                        availableQuantity: 1,
                        condition: 1,
                        brand: 1,
                        model: 1,
                        image: 1,
                        terms: 1,
                        ownerName: 1,
                        ownerEmail: 1,
                    },
                }
            );

            if (!equipment) {
                return res.status(404).send({
                    message: "This equipment is unavailable or not approved.",
                });
            }

            res.set("Cache-Control", "no-store");
            res.send(equipment);
        } catch (error) {
            console.error("Load equipment details failed:", error.message);

            res.status(500).send({
                message: "Unable to load equipment details.",
            });
        }
    });
};