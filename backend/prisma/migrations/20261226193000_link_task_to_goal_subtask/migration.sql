-- AlterTable
ALTER TABLE "tasks" ADD COLUMN "goal_subtask_id" TEXT;

-- CreateIndex
CREATE INDEX "tasks_user_id_goal_subtask_id_idx" ON "tasks"("user_id", "goal_subtask_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_subtask_id_fkey" FOREIGN KEY ("goal_subtask_id") REFERENCES "goal_subtasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
