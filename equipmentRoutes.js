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
            callback(new Error("Unsupported image type."));
            return;
        }

        callback(null, true);
    },
});

const receiveImage = upload.single("image");

export const uploadImage = (req, res, next) => {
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

const createUploadError = (message, statusCode) => {
    const error = new Error(message);

    error.statusCode = statusCode;

    return error;
};

export const uploadToImgbb = async (file) => {
    const apiKey = process.env.IMGBB_API_KEY?.trim();

    if (!apiKey) {
        throw createUploadError(
            "Image upload is not configured. Please contact the administrator.",
            503
        );
    }

    const imageForm = new FormData();

    imageForm.append("image", file.buffer.toString("base64"));

    // The same timeout covers sending the image and reading the response.
    const uploadSignal = AbortSignal.timeout(45000);

    let response;
    let responseText;

    try {
        response = await fetch(
            `https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`,
            {
                method: "POST",
                body: imageForm,
                signal: uploadSignal,
            }
        );

        responseText = await response.text();
    } catch (error) {
        if (
            uploadSignal.aborted ||
            error.name === "TimeoutError" ||
            error.name === "AbortError"
        ) {
            throw createUploadError(
                "The image upload timed out. Try a smaller photo or check your connection.",
                504
            );
        }

        // Log only the error code, avoiding URLs containing the API key.
        console.error(
            "ImgBB connection failed:",
            error.cause?.code || error.code || error.name
        );

        throw createUploadError(
            "Unable to connect to the image upload service. Please try again.",
            502
        );
    }

    let data;

    try {
        data = JSON.parse(responseText);
    } catch {
        console.error(
            "ImgBB returned an unexpected response. HTTP status:",
            response.status
        );

        throw createUploadError(
            "The image upload service returned an unexpected response. Please try again.",
            502
        );
    }

    if (
        !response.ok ||
        data.success !== true ||
        typeof data.data?.url !== "string"
    ) {
        console.error("ImgBB rejected the upload:", {
            httpStatus: response.status,
            errorCode: data.error?.code || "unknown",
        });

        throw createUploadError(
            "The image upload service rejected this upload. Try another photo. If it continues, check the server's imgbb API key.",
            502
        );
    }

    return data.data.url;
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

                const image = await uploadToImgbb(req.file);
                const now = new Date();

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
                    image,
                    terms: equipment.terms.trim(),

                    status: "pending",

                    ownerId: req.user.id,
                    ownerName: req.user.name,
                    ownerEmail: req.user.email,

                    createdAt: now,
                    updatedAt: now,
                };

                const result = await equipmentCollection.insertOne(
                    newEquipment
                );

                res.status(201).send({
                    message: "Equipment submitted for admin approval!",
                    insertedId: result.insertedId,
                });
            } catch (error) {
                console.error("Add equipment failed:", error.message);

                const statusCode = error.statusCode || 500;

                res.status(statusCode).send({
                    message:
                        statusCode === 500
                            ? "Unable to add equipment. Please try again."
                            : error.message,
                });
            }
        }
    );
};