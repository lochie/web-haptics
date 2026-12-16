import { useLayoutEffect, useState } from "react";

import styles from "./styles.module.scss";
import { TextMorph } from "torph/react";
import { useHaptics } from "../../hooks/useHaptics";
import { highlight, tokenize } from "./highlight";

const PLUGINS = [highlight()];

// torph's root sets white-space: nowrap, which drops leading indentation
const PRE = { whiteSpace: "pre" } as const;

const Tokens = ({ code }: { code: string }) =>
  tokenize(code).map(({ string, kind }, i) =>
    kind ? (
      <span key={i} data-kind={kind}>
        {string}
      </span>
    ) : (
      string
    ),
  );

const Morph = ({ code }: { code: string }) => {
  const [mounted, setMounted] = useState(false);
  // In a layout effect so TextMorph mounts before paint; it boxes its text only once mounted
  useLayoutEffect(() => setMounted(true), []);
  return mounted ? (
    <TextMorph plugins={PLUGINS} style={PRE}>
      {code}
    </TextMorph>
  ) : (
    <Tokens code={code} />
  );
};

export const CodeBlock = ({
  code,
  lang,
  morph,
  prefix,
}: {
  code: string;
  /** `bash` or `text` stays plain. */
  lang?: string;
  /** Morphs between values of `code`, still highlighted. */
  morph?: boolean;
  prefix?: React.ReactNode;
}) => {
  const { trigger } = useHaptics();

  const [isCopied, setIsCopied] = useState(false);

  const plain = lang === "bash" || lang === "text";

  return (
    <div className={styles.container}>
      <button
        className={styles.copy}
        onClick={() => {
          if (code) {
            // Synchronously, before anything that can throw: on iOS the
            // haptic only plays if trigger() runs during the tap's click.
            trigger();
            setIsCopied(true);
            // Undefined on non-secure origins (e.g. a LAN IP over http).
            navigator.clipboard?.writeText(code.toString()).catch(() => {});
            setTimeout(() => {
              setIsCopied(false);
            }, 2000);
          }
        }}
      >
        <TextMorph>{isCopied ? "Copied" : "Copy"}</TextMorph>
      </button>
      <pre>
        {prefix}
        {plain ? (
          morph ? (
            <TextMorph style={PRE}>{code}</TextMorph>
          ) : (
            code
          )
        ) : morph ? (
          <Morph code={code} />
        ) : (
          <Tokens code={code} />
        )}
      </pre>
    </div>
  );
};
