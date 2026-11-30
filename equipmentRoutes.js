import multer from "multer";
import { verifyOwner } from "./verifyRoles.js";
import { validateEquipment } from "./validateEquipment.js";

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 3 * 1024 * 1024,
        files: 1,
        fields: 15,
        fieldSize: 10 * 1024,
    },

    fileFilter: (_req, file, callback) => {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp",
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            callback(new Error("Please upload a JPEG, PNG, or WebP image."));
            return;
        }

        callback(null, true);
    },
});

const receiveImage = upload.single("image");

const uploadImage = (req, res, next) => {
    receiveImage(req, res, (error) => {
        if (error) {
            return res.status(400).send({
                message:
                    error.code === "LIMIT_FILE_SIZE"
                        ? "Image size cannot exceed 3 MB."
                        : "Please upload one JPEG, PNG, or WebP image up to 3 MB.",
            });
        }

        next();
    });
};

export const addEquipmentRoutes = (app, db, verifyToken) => {
    const equipmentCollection = db.collection("equipment");

    app.post(
        "/api/equipment",
        verifyToken,
        verifyOwner,
        uploadImage,
        async (req, res) => {
            try {
                const equipment = req.body || {};

                const errorMessage = validateEquipment(equipment);

                if (errorMessage) {
                    return res.status(400).send({
                        message: errorMessage,
                    });
                }

                if (!req.file) {
                    return res.status(400).send({
                        message: "Please upload an equipment image.",
                    });
                }

                if (!process.env.IMGBB_API_KEY) {
                    return res.status(503).send({
                        message: "Image uploads are not configured on the server.",
                    });
                }

                const imageForm = new FormData();

                imageForm.append(
                    "image",
                    req.file.buffer.toString("base64")
                );

                const uploadResponse = await fetch(
                    `https://api.imgbb.com/1/upload?key=${encodeURIComponent(
                        process.env.IMGBB_API_KEY
                    )}`,
                    {
                        method: "POST",
                        body: imageForm,
                        signal: AbortSignal.timeout(20000),
                    }
                );

                const uploadData = await uploadResponse.json();

                if (
                    !uploadResponse.ok ||
                    !uploadData.success ||
                    !uploadData.data?.url
                ) {
                    return res.status(502).send({
                        message: "Image upload failed. Please try another image.",
                    });
                }

                const newEquipment = {
                    name: equipment.name.trim(),
                    description: equipment.description.trim(),
                    category: equipment.category,
                    location: equipment.location.trim(),

                    rentalPrice:
                        Math.round(Number(equipment.rentalPrice) * 100) / 100,

                    currency: "usd",
                    rentalType: equipment.rentalType,

                    availableQuantity: Number(equipment.availableQuantity),

                    condition: equipment.condition,
                    brand: equipment.brand.trim(),
                    model: equipment.model.trim(),
                    image: uploadData.data.url,
                    terms: equipment.terms.trim(),

                    status: "pending",

                    ownerId: req.user.id,
                    ownerName: req.user.name,
                    ownerEmail: req.user.email,

                    createdAt: new Date(),
                    updatedAt: new Date(),
                };

                const result = await equipmentCollection.insertOne(newEquipment);

                res.status(201).send({
                    message: "Equipment submitted for admin approval!",
                    insertedId: result.insertedId,
                });
            } catch (error) {
                console.error("Add equipment failed:", error.message);

                res.status(500).send({
                    message: "Unable to add equipment. Please try again.",
                });
            }
        }
    );
};