export function Footer({ author }: { author: string }) {
  return (
    <footer id="footer">
      <div>
        <span>
          Based on{" "}
          <a
            className="link"
            href="https://github.com/michaelneuper/hugo-texify3"
            target="_blank"
            rel="noopener noreferrer"
          >
            TeXify3
          </a>{" "}
          (Next.js port)
        </span>
      </div>
      <div>
        <span>
          Copyright © {new Date().getFullYear()} {author}
        </span>
      </div>
    </footer>
  );
}
