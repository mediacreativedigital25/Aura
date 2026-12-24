import React, { useState } from 'react';
import { X, ArrowRight, User } from 'lucide-react';
import { HomepageConfig, BlogPostItem } from '../types/mua';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';

interface BlogSectionProps {
  config?: HomepageConfig['blog'];
  artistName?: string;
}

export const BlogSection: React.FC<BlogSectionProps> = ({
  config = INITIAL_HOMEPAGE_CONFIG.blog,
  artistName = '',
}) => {
  const [selectedPost, setSelectedPost] = useState<BlogPostItem | null>(null);
  const posts = config.posts || [];

  const styles = resolveSectionStyles('blog', config.style);

  return (
    <section
      id="blog"
      style={styles.sectionStyle}
      className={`${styles.paddingClass} bg-stone-100/60 border-t border-stone-200/70`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className={`${styles.textAlignClass} max-w-2xl ${styles.blockAlignClass} mb-14`}>
          {config.kicker && (
            <div
              style={styles.kickerStyle}
              className={`flex items-center ${styles.flexJustifyClass} gap-2 text-xs uppercase tracking-widest text-stone-500 font-medium mb-3`}
            >
              <span>{config.kicker}</span>
            </div>
          )}
          <h2
            style={styles.headingStyle}
            className={`${styles.headingSizeClass} text-stone-900 tracking-tight [text-wrap:balance]`}
          >
            {config.title}
          </h2>
          <p
            style={styles.bodyStyle}
            className={`mt-3 ${styles.bodySizeClass} text-stone-600`}
          >
            {config.subtitle}
          </p>
        </div>

        {/* Articles Grid: 2 cols on mobile, 3 cols on tablet, 4 cols on desktop */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {posts.map((post) => (
            <article
              key={post.id}
              onClick={() => setSelectedPost(post)}
              className="bg-white rounded-xl sm:rounded-2xl border border-stone-200/90 overflow-hidden shadow-xs hover:shadow-md transition-all duration-300 flex flex-col justify-between cursor-pointer group"
            >
              <div>
                {post.image?.trim() && (
                  <div className="aspect-16/10 overflow-hidden bg-stone-100 relative">
                    <img
                      src={post.image}
                      alt={post.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-500"
                    />
                  </div>
                )}

                <div className="p-3 sm:p-5">
                  {/* Clean unboxed metadata with typographic separators */}
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] sm:text-xs text-stone-500 mb-1.5">
                    <span className="uppercase tracking-wider font-medium text-stone-700 truncate">{post.category}</span>
                    <span aria-hidden="true" className="text-stone-300">·</span>
                    <span className="truncate">{post.date}</span>
                    <span aria-hidden="true" className="text-stone-300 hidden sm:inline">·</span>
                    <span className="hidden sm:inline">{post.readTime}</span>
                  </div>

                  <h3
                    style={{
                      fontFamily: styles.headingStyle.fontFamily,
                    }}
                    className="text-sm sm:text-lg font-normal text-stone-900 leading-snug group-hover:text-stone-700 transition-colors line-clamp-2"
                  >
                    {post.title}
                  </h3>

                  <p className="mt-1.5 text-[11px] sm:text-xs text-stone-600 leading-relaxed line-clamp-2">
                    {post.snippet}
                  </p>
                </div>
              </div>

              <div className="p-3 sm:p-5 pt-0">
                <span className="text-[11px] sm:text-xs font-semibold text-stone-900 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  <span className="truncate">Baca Selengkapnya</span>
                  <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                </span>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Article Modal Reader */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="relative bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-stone-200 overflow-hidden my-6">
            <button
              onClick={() => setSelectedPost(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
              aria-label="Tutup Artikel"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-xs text-stone-500 mb-3">
              <span className="font-semibold text-stone-900">{selectedPost.category}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedPost.date}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedPost.readTime}</span>
            </div>

            <h3
              style={{ fontFamily: styles.headingStyle.fontFamily }}
              className="text-2xl sm:text-3xl text-stone-900 font-normal leading-snug mb-4"
            >
              {selectedPost.title}
            </h3>

            {selectedPost.image?.trim() && (
              <div className="aspect-16/9 rounded-xl overflow-hidden mb-6 bg-stone-100">
                <img
                  src={selectedPost.image}
                  alt={selectedPost.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="space-y-4 text-xs sm:text-sm text-stone-700 leading-relaxed">
              {selectedPost.content.map((paragraph, pIdx) => (
                <p key={pIdx}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-8 pt-4 border-t border-stone-100 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-stone-500">
                <User className="w-4 h-4 text-stone-400" />
                <span>
                  Ditulis oleh {artistName ? `${artistName} · ` : ''}Tim Atelier
                </span>
              </div>

              <button
                onClick={() => setSelectedPost(null)}
                className="px-4 py-2 bg-stone-900 text-white rounded-lg text-xs font-medium hover:bg-stone-800"
              >
                Selesai Membaca
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
