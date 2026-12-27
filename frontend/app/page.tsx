import HomeView from "@/components/home/HomeView";
import { getHomePage, renderStamp } from "@/lib/serverCatalog";

// Montada a cada visita: preço e estoque sempre atuais.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { home, categories, covers, heroShapes, looks, gallery } = await getHomePage();

  return (
    <HomeView
      initialHome={home}
      categories={categories}
      covers={covers}
      heroShapes={heroShapes}
      initialLooks={looks}
      initialGallery={gallery}
      renderedAt={renderStamp()}
    />
  );
}
