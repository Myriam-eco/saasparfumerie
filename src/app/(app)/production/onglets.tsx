import { Onglets } from "@/components/ui";

export function OngletsProduction({ actif }: { actif: string }) {
  return (
    <Onglets
      actif={actif}
      items={[
        { href: "/production", label: "Fabrication et lots" },
        { href: "/production/composants", label: "Composants" },
        { href: "/production/recettes", label: "Recettes" },
      ]}
    />
  );
}
