export const validateRental = (rental) => {
    if (
        typeof rental.startDate !== "string" ||
        typeof rental.endDate !== "string"
    ) {
        return "Please select the rental start and return dates.";
    }

    const startDate = new Date(`${rental.startDate}T00:00:00.000Z`);
    const endDate = new Date(`${rental.endDate}T00:00:00.000Z`);

    if (
        Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime())
    ) {
        return "Please select valid rental dates.";
    }

    if (
        startDate.toISOString().slice(0, 10) !== rental.startDate ||
        endDate.toISOString().slice(0, 10) !== rental.endDate
    ) {
        return "Please select valid rental dates.";
    }

    const today = new Date().toISOString().slice(0, 10);

    if (rental.startDate < today) {
        return "The rental start date cannot be in the past.";
    }

    if (endDate <= startDate) {
        return "Return date must be after the start date.";
    }

    const days = (endDate - startDate) / (24 * 60 * 60 * 1000);

    if (days > 365) {
        return "A rental cannot exceed 365 days.";
    }

    if (
        !Number.isInteger(rental.quantity) ||
        rental.quantity < 1 ||
        rental.quantity > 100000
    ) {
        return "Please enter a valid whole-number quantity.";
    }

    if (
        typeof rental.contactNumber !== "string" ||
        rental.contactNumber.trim().length < 6 ||
        rental.contactNumber.trim().length > 30
    ) {
        return "Contact number must contain between 6 and 30 characters.";
    }

    if (
        typeof rental.deliveryAddress !== "string" ||
        !rental.deliveryAddress.trim() ||
        rental.deliveryAddress.length > 500
    ) {
        return "Please enter a delivery address of up to 500 characters.";
    }

    if (
        rental.notes !== undefined &&
        (typeof rental.notes !== "string" || rental.notes.length > 1000)
    ) {
        return "Additional notes cannot exceed 1,000 characters.";
    }

    return "";
};