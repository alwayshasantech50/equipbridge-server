import { ObjectId } from "mongodb";
import { validateRental } from "./validateRental.js";

export const rentalError = (status, message) => {
    const error = new Error(message);

    error.status = status;

    return error;
};

export const calculateRentalPrice = (equipment, rental) => {
    const rentalPeriods = {
        Daily: 1,
        Weekly: 7,
        Monthly: 30,
    };

    const periodDays = rentalPeriods[equipment.rentalType];

    if (!periodDays || equipment.currency !== "usd") {
        throw rentalError(
            503,
            "Pricing is unavailable for this equipment."
        );
    }

    const startDate = new Date(
        rental.startDate + "T00:00:00.000Z"
    );

    const endDate = new Date(
        rental.endDate + "T00:00:00.000Z"
    );

    const days = (endDate - startDate) / 86400000;

    const periods = Math.ceil(days / periodDays);

    // Stripe receives money in cents, not dollars.
    const unitPriceCents = Math.round(
        Number(equipment.rentalPrice) * 100
    );

    const totalCents =
        unitPriceCents * periods * rental.quantity;

    if (
        !Number.isSafeInteger(unitPriceCents) ||
        unitPriceCents < 1 ||
        !Number.isSafeInteger(totalCents) ||
        totalCents < 50 ||
        totalCents > 99999999
    ) {
        throw rentalError(
            400,
            "The rental total must be between $0.50 and $999,999.99."
        );
    }

    return {
        days,
        periods,
        unitPriceCents,
        unitPrice: unitPriceCents / 100,
        totalCents,
        totalAmount: totalCents / 100,
        currency: "usd",
    };
};

export const calculateAvailableQuantity = (
    stock,
    startDate,
    endDate,
    reservations
) => {
    let availableQuantity = stock;

    // Check each rental day to find the lowest available stock.
    for (
        let day = startDate.getTime();
        day < endDate.getTime();
        day += 86400000
    ) {
        let occupiedQuantity = 0;

        for (const reservation of reservations) {
            const reservationStart = new Date(
                reservation.startDate
            ).getTime();

            const reservationEnd = new Date(
                reservation.endDate
            ).getTime();

            if (
                reservationStart < day + 86400000 &&
                reservationEnd > day
            ) {
                occupiedQuantity += reservation.quantity;
            }
        }

        availableQuantity = Math.min(
            availableQuantity,
            stock - occupiedQuantity
        );
    }

    return Math.max(0, availableQuantity);
};

export const getRentalQuote = async (
    db,
    id,
    rental,
    session
) => {
    if (!ObjectId.isValid(id)) {
        throw rentalError(400, "Invalid equipment ID.");
    }

    const errorMessage = validateRental(rental);

    if (errorMessage) {
        throw rentalError(400, errorMessage);
    }

    const equipmentId = new ObjectId(id);

    const options = session ? { session } : {};

    const equipment = await db.collection("equipment").findOne(
        {
            _id: equipmentId,
            status: "approved",
        },
        options
    );

    if (!equipment) {
        throw rentalError(
            404,
            "This equipment is unavailable or not approved."
        );
    }

    const startDate = new Date(
        rental.startDate + "T00:00:00.000Z"
    );

    const endDate = new Date(
        rental.endDate + "T00:00:00.000Z"
    );

    const overlappingDates = {
        equipmentId,
        startDate: { $lt: endDate },
        endDate: { $gt: startDate },
    };

    const bookings = await db
        .collection("bookings")
        .find(
            {
                ...overlappingDates,
                paymentStatus: "paid",
                bookingStatus: {
                    $in: ["confirmed", "active"],
                },
            },
            options
        )
        .project({
            startDate: 1,
            endDate: 1,
            quantity: 1,
        })
        .toArray();

    const holds = await db
        .collection("rentalHolds")
        .find(
            {
                ...overlappingDates,
                status: "pending",
            },
            options
        )
        .project({
            startDate: 1,
            endDate: 1,
            quantity: 1,
        })
        .toArray();

    const availableQuantity = calculateAvailableQuantity(
        equipment.availableQuantity,
        startDate,
        endDate,
        [...bookings, ...holds]
    );

    if (rental.quantity > availableQuantity) {
        throw rentalError(
            409,
            "Only " +
            availableQuantity +
            " units are available for these dates."
        );
    }

    return {
        equipment,
        equipmentId: equipment._id,
        equipmentName: equipment.name,
        rentalType: equipment.rentalType,
        quantity: rental.quantity,
        availableQuantity,
        ...calculateRentalPrice(equipment, rental),

        rental: {
            startDate: rental.startDate,
            endDate: rental.endDate,
            quantity: rental.quantity,
            contactNumber: rental.contactNumber.trim(),
            deliveryAddress: rental.deliveryAddress.trim(),
            notes: (rental.notes || "").trim(),
        },
    };
};