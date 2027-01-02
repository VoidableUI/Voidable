class AddLayoutToUsers < ActiveRecord::Migration[8.1]
  def change
    add_column :users, :layout, :string
  end
end
