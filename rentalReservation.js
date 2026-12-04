import { ObjectId } from "mongodb";
import { validateRental } from "./validateRental.js";
import { getRentalQuote, rentalError } from "./rentalService.js";

export const createRentalReservation = async (db, client) => {
    const equipmentCollection = db.collection("equipment");
    const holdsCollection = db.collection("rentalHolds");

    // Retrying the same checkout must not create another reservation.
    await holdsCollection.createIndex(
        { userId: 1, requestId: 1 },
        { unique: true }
    );

    // Each customer can have one unfinished checkout.
    await holdsCollection.createIndex(
        { userId: 1 },
        {
            unique: true,
            partialFilterExpression: {
                status: "pending",
            },
        }
    );

    const checkoutConflict = (hold, message) => {
        const error = rentalError(409, message);

        error.holdId = hold._id.toString();

        return error;
    };

    const checkPreviousRequest = (hold, requestData) => {
        if (hold.requestData !== requestData) {
            throw checkoutConflict(
                hold,
                "This checkout belongs to different rental details. Complete or cancel it first."
            );
        }

        return hold;
    };

    const reserveRental = async (
        user,
        equipmentId,
        rental,
        requestId
    ) => {
        if (!ObjectId.isValid(equipmentId)) {
            throw rentalError(400, "Invalid equipment ID.");
        }

        if (
            typeof requestId !== "string" ||
            !/^[a-zA-Z0-9-]{16,80}$/.test(requestId)
        ) {
            throw rentalError(
                400,
                "Please start a new checkout attempt."
            );
        }

        const errorMessage = validateRental(rental);

        if (errorMessage) {
            throw rentalError(400, errorMessage);
        }

        const id = new ObjectId(equipmentId);

        const normalizedRental = {
            startDate: rental.startDate,
            endDate: rental.endDate,
            quantity: rental.quantity,
            contactNumber: rental.contactNumber.trim(),
            deliveryAddress: rental.deliveryAddress.trim(),
            notes: (rental.notes || "").trim(),
        };

        const requestData = JSON.stringify({
            equipmentId: id.toString(),
            ...normalizedRental,
        });

        const previous = await holdsCollection.findOne({
            userId: user.id,
            requestId,
        });

        if (previous) {
            return checkPreviousRequest(previous, requestData);
        }

        const session = client.startSession();

        try {
            return await session.withTransaction(
                async () => {
                    const sameRequest = await holdsCollection.findOne(
                        {
                            userId: user.id,
                            requestId,
                        },
                        { session }
                    );

                    if (sameRequest) {
                        return checkPreviousRequest(
                            sameRequest,
                            requestData
                        );
                    }

                    const unfinished = await holdsCollection.findOne(
                        {
                            userId: user.id,
                            status: "pending",
                        },
                        { session }
                    );

                    if (unfinished) {
                        throw checkoutConflict(
                            unfinished,
                            "You already have an unfinished checkout. Complete or cancel it first."
                        );
                    }

                    // Writing this record makes competing reservations
                    // for the same equipment conflict and retry.
                    const equipment =
                        await equipmentCollection.findOneAndUpdate(
                            {
                                _id: id,
                                status: "approved",
                            },
                            {
                                $inc: {
                                    rentalLockVersion: 1,
                                },
                                $set: {
                                    rentalProtected: true,
                                },
                            },
                            {
                                session,
                                returnDocument: "after",
                                includeResultMetadata: false,
                            }
                        );

                    if (!equipment) {
                        throw rentalError(
                            404,
                            "This equipment is unavailable or not approved."
                        );
                    }

                    // Recalculate using database values inside
                    // the same transaction.
                    const quote = await getRentalQuote(
                        db,
                        id,
                        normalizedRental,
                        session
                    );

                    const now = new Date();

                    const hold = {
                        _id: new ObjectId(),

                        userId: user.id,
                        customerName: user.name,
                        customerEmail: user.email,

                        requestId,
                        requestData,

                        equipmentId: equipment._id,
                        equipmentName: equipment.name,
                        equipmentImage: equipment.image,

                        ownerId: equipment.ownerId,
                        ownerName: equipment.ownerName,
                        ownerEmail: equipment.ownerEmail,

                        startDate: new Date(
                            normalizedRental.startDate +
                            "T00:00:00.000Z"
                        ),

                        endDate: new Date(
                            normalizedRental.endDate +
                            "T00:00:00.000Z"
                        ),

                        quantity: quote.quantity,
                        days: quote.days,
                        periods: quote.periods,
                        rentalType: quote.rentalType,

                        unitPriceCents: quote.unitPriceCents,
                        totalCents: quote.totalCents,
                        totalAmount: quote.totalAmount,
                        currency: quote.currency,

                        contactNumber:
                            normalizedRental.contactNumber,

                        deliveryAddress:
                            normalizedRental.deliveryAddress,

                        notes: normalizedRental.notes,

                        status: "pending",
                        createdAt: now,
                        updatedAt: now,
                    };

                    await holdsCollection.insertOne(
                        hold,
                        { session }
                    );

                    return hold;
                },
                {
                    readConcern: {
                        level: "snapshot",
                    },
                    writeConcern: {
                        w: "majority",
                    },
                    readPreference: "primary",
                }
            );
        } catch (error) {
            // Handle simultaneous requests that meet a unique index.
            if (error.code === 11000) {
                const sameRequest = await holdsCollection.findOne({
                    userId: user.id,
                    requestId,
                });

                if (sameRequest) {
                    return checkPreviousRequest(
                        sameRequest,
                        requestData
                    );
                }

                const unfinished = await holdsCollection.findOne({
                    userId: user.id,
                    status: "pending",
                });

                if (unfinished) {
                    throw checkoutConflict(
                        unfinished,
                        "You already have an unfinished checkout. Complete or cancel it first."
                    );
                }
            }

            throw error;
        } finally {
            await session.endSession();
        }
    };

    return reserveRental;
};