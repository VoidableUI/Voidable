module Voidable
  module Hotwire
    # The page a dialog goes back to when it closes, carried in the address (`?return_to=/samples?page=2`, encoded).
    #
    # Every controller has `voidable_return_to`, and every view: the path in `params[:return_to]`, or nil
    # when there is none or when it is not a path of this site. Use it for every link, field and redirect that
    # passes the path on, and never `params[:return_to]` itself, which anybody can write into a link.
    module ReturnTo
      def self.included(controller)
        controller.helper_method :voidable_return_to
      end

      private

      def voidable_return_to
        given = params[:return_to]
        # url_from refuses another host, `//host` and `/\host`. It accepts this site's full address, which is no path.
        return unless given.is_a?(String) && given.start_with?("/") && url_from(given)

        # Without a return_to of its own, so that the address does not grow with every page.
        path, query = given.split("?", 2)
        kept = query.to_s.split("&").reject { |pair| pair.start_with?("return_to=") }
        kept.empty? ? path : "#{path}?#{kept.join("&")}"
      end
    end
  end
end
