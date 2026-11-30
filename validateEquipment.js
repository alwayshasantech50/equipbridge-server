const categories = [
    "Construction Equipment",
    "Photography Equipment",
    "Vehicles & Transportation",
    "Agriculture Equipment",
    "Electronics",
    "Event Equipment",
];

const rentalTypes = ["Daily", "Weekly", "Monthly"];

const conditions = ["New", "Like New", "Good", "Fair"];

export const validateEquipment = (equipment) => {
    const textFields = [
        "name",
        "description",
        "location",
        "brand",
        "model",
        "terms",
    ];

    for (const field of textFields) {
        if (
            typeof equipment[field] !== "string" ||
            !equipment[field].trim()
        ) {
            return `Please complete the ${field} field.`;
        }

        if (equipment[field].length > 5000) {
            return `The ${field} field is too long.`;
        }
    }

    if (!categories.includes(equipment.category)) {
        return "Please select a valid category.";
    }

    if (!rentalTypes.includes(equipment.rentalType)) {
        return "Please select a valid rental type.";
    }

    if (!conditions.includes(equipment.condition)) {
        return "Please select the equipment condition.";
    }

    const price = Number(equipment.rentalPrice);

    if (
        typeof equipment.rentalPrice !== "string" ||
        !Number.isFinite(price) ||
        price < 0.01 ||
        price > 1000000
    ) {
        return "Rental price must be between 0.01 and 1,000,000.";
    }

    const quantity = Number(equipment.availableQuantity);

    if (
        typeof equipment.availableQuantity !== "string" ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 100000
    ) {
        return "Quantity must be a whole number between 1 and 100,000.";
    }

    return "";
};