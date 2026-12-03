import { ObjectId } from "mongodb";
import { verifyRenter } from "./verifyRoles.js";
import { validateRental } from "./validateRental.js";

export const addRentalQuoteRoutes = (app, db, verifyToken) => {
    const equipmentCollection = db.collection("equipment");
    const bookingsCollection = db.collection("bookings");
    const holdsCollection = db.collection("rentalHolds");

    app.post(
        "/api/equipment/:id/quote",
        verifyToken,
        verifyRenter,
        async (req, res) => {
            try {
                const id = req.params.id;
                const rental = req.body || {};

                if (!ObjectId.isValid(id)) {
                    return res.status(400).send({
                        message: "Invalid equipment ID.",
                    });
                }

                const errorMessage = validateRental(rental);

                if (errorMessage) {
                    return res.status(400).send({
                        message: errorMessage,
                    });
                }

                const equipmentId = new ObjectId(id);

                const equipment = await equipmentCollection.findOne({
                    _id: equipmentId,
                    status: "approved",
                });

                if (!equipment) {
                    return res.status(404).send({
                        message: "This equipment is unavailable or not approved.",
                    });
                }

                const startDate = new Date(
                    `${rental.startDate}T00:00:00.000Z`
                );

                const endDate = new Date(
                    `${rental.endDate}T00:00:00.000Z`
                );

                const overlappingDates = {
                    equipmentId,
                    startDate: { $lt: endDate },
                    endDate: { $gt: startDate },
                };

                const bookings = await bookingsCollection
                    .find({
                        ...overlappingDates,
                        paymentStatus: "paid",
                        bookingStatus: { $in: ["confirmed", "active"] },
                    })
                    .project({
                        startDate: 1,
                        endDate: 1,
                        quantity: 1,
                    })
                    .toArray();

                const holds = await holdsCollection
                    .find({
                        ...overlappingDates,
                        status: "pending",
                        expiresAt: { $gt: new Date() },
                    })
                    .project({
                        startDate: 1,
                        endDate: 1,
                        quantity: 1,
                    })
                    .toArray();

                const reservations = [...bookings, ...holds];

                const oneDay = 24 * 60 * 60 * 1000;

                let availableQuantity = equipment.availableQuantity;

                // Find the lowest available stock across the requested days.
                for (
                    let day = startDate.getTime();
                    day < endDate.getTime();
                    day += oneDay
                ) {
                    let occupiedQuantity = 0;

                    for (const reservation of reservations) {
                        const reservedStart = new Date(
                            reservation.startDate
                        ).getTime();

                        const reservedEnd = new Date(
                            reservation.endDate
                        ).getTime();

                        if (reservedStart < day + oneDay && reservedEnd > day) {
                            occupiedQuantity += reservation.quantity;
                        }
                    }

                    availableQuantity = Math.min(
                        availableQuantity,
                        equipment.availableQuantity - occupiedQuantity
                    );
                }

                availableQuantity = Math.max(0, availableQuantity);

                if (rental.quantity > availableQuantity) {
                    return res.status(409).send({
                        message: `Only ${availableQuantity} units are available for these dates.`,
                    });
                }

                const periodLengths = {
                    Daily: 1,
                    Weekly: 7,
                    Monthly: 30,
                };

                const periodDays = periodLengths[equipment.rentalType];

                if (!periodDays || equipment.currency !== "usd") {
                    return res.status(503).send({
                        message: "Pricing is unavailable for this equipment.",
                    });
                }

                const days = (endDate - startDate) / oneDay;
                const periods = Math.ceil(days / periodDays);

                const unitPriceCents = Math.round(
                    Number(equipment.rentalPrice) * 100
                );

                const totalCents =
                    unitPriceCents * periods * rental.quantity;

                if (
                    !Number.isSafeInteger(totalCents) ||
                    totalCents < 50 ||
                    totalCents > 99999999
                ) {
                    return res.status(400).send({
                        message:
                            "The rental total must be between $0.50 and $999,999.99.",
                    });
                }

                res.set("Cache-Control", "no-store");

                res.send({
                    equipmentId: equipment._id,
                    equipmentName: equipment.name,
                    rentalType: equipment.rentalType,

                    days,
                    periods,
                    quantity: rental.quantity,
                    availableQuantity,

                    unitPrice: unitPriceCents / 100,
                    totalCents,
                    totalAmount: totalCents / 100,
                    currency: "usd",

                    rental: {
                        startDate: rental.startDate,
                        endDate: rental.endDate,
                        quantity: rental.quantity,
                        contactNumber: rental.contactNumber.trim(),
                        deliveryAddress: rental.deliveryAddress.trim(),
                        notes: (rental.notes || "").trim(),
                    },
                });
            } catch (error) {
                console.error("Rental quote failed:", error.message);

                res.status(500).send({
                    message: "Unable to check this rental. Please try again.",
                });
            }
        }
    );
};