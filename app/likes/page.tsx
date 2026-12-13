"use client";
import { TopBar } from "@/components/ui";
import { LikesPage } from "@/components/likes";

export default function Likes() {
  return (
    <main>
      <TopBar title="Likes" />
      <LikesPage />
    </main>
  );
}
