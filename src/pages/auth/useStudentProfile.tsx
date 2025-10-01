import { useEffect, useState } from "react";
import { cookieStore, AUTH_TOKEN_KEY } from "@/lib/utils";
import { API_BASE_URL } from "@/utils/constants";

export type UseStudentProfile = {
    id: string;
    name: string;
    email: string;
    collegeName?: string;
    createdAt: string;
};

export function useStudentProfile() {
    const [profile, setProfile] = useState<UseStudentProfile | null>(null);

    useEffect(() => {
        const token = cookieStore.get(AUTH_TOKEN_KEY);
        const studentId = localStorage.getItem("studentId");
        // only attempt to fetch when we have a token and a studentId
        if (!token || !studentId) return;

        fetch(`${API_BASE_URL}/students/${studentId}`, {
            headers: { Authorization: `Bearer ${token}` },
        })
            .then((res) => {
                if (!res.ok) throw new Error(`Failed to load profile (${res.status})`);
                return res.json();
            })
            .then(setProfile)
            .catch((err) => console.error("Failed to load profile", err));
    }, []);

    return profile;
}
