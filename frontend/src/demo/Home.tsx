import {
  HomeContent,
  type HomeContentLinkProps,
} from "../components/HomeContent";

const links = {
  family: "#family",
  volunteer: "#volunteer",
  command: "#command",
};

function DemoLink({ to, ...props }: HomeContentLinkProps) {
  return <a href={to} {...props} />;
}

export default function Home() {
  return <HomeContent links={links} ServiceLink={DemoLink} />;
}
