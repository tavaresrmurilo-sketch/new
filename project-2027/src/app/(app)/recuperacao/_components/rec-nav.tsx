import { SubNav } from "@/components/ui/sub-nav";

export function RecNav() {
  return (
    <SubNav
      id="recuperacao"
      items={[
        { href: "/recuperacao", label: "Hoje", exact: true },
        { href: "/recuperacao/sono", label: "Sono" },
        { href: "/recuperacao/mobilidade", label: "Mobilidade" },
      ]}
    />
  );
}
