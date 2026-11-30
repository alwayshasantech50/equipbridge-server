export const validateProfile = (profile) => {
    if (profile.name !== undefined) {
        if (
            typeof profile.name !== "string" ||
            !profile.name.trim() ||
            profile.name.trim().length > 80
        ) {
            return "Name must contain between 1 and 80 characters.";
        }
    }

    if (profile.image !== undefined) {
        if (typeof profile.image !== "string") {
            return "Please enter a valid photo URL.";
        }

        try {
            const imageURL = new URL(profile.image);

            if (
                imageURL.protocol !== "https:" &&
                imageURL.protocol !== "http:"
            ) {
                return "Photo URL must start with http:// or https://.";
            }
        } catch {
            return "Please enter a valid photo URL.";
        }
    }

    if (profile.phone !== undefined) {
        if (
            typeof profile.phone !== "string" ||
            profile.phone.length > 30
        ) {
            return "Phone number cannot exceed 30 characters.";
        }
    }

    if (profile.address !== undefined) {
        if (
            typeof profile.address !== "string" ||
            profile.address.length > 300
        ) {
            return "Address cannot exceed 300 characters.";
        }
    }

    return "";
};